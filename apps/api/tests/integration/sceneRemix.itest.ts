/// <reference types="@cloudflare/vitest-plugin/types" />
import { applyD1Migrations, env, SELF } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';

interface TestEnvWithMigrations extends Env {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
}

const ORIGIN = 'https://vibestage-sit.toniboy.io.vn';

function sendJson(path: string, method: 'GET' | 'POST', body?: unknown, cookie?: string) {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (cookie) headers.cookie = cookie;
  return SELF.fetch(`${ORIGIN}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

const postRemix = (sceneId: string, cookie?: string) =>
  sendJson(`/api/v1/scenes/${sceneId}/remix`, 'POST', undefined, cookie);

const queryOne = (sql: string, arg: string) => env.DB.prepare(sql).bind(arg).first();

async function expectErr(res: Response, status: number, code: string) {
  expect(res.status).toBe(status);
  expect(((await res.json()) as { error: { code: string } }).error.code).toBe(code);
}

async function seedSession(userKey: string, plan: 'free' | 'pro' = 'free') {
  const res = await sendJson('/api/v1/dev/seed-session', 'POST', { userKey, plan });
  expect(res.status).toBe(200);
  const cookie = (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  return { cookie, userId: ((await res.json()) as { user: { id: string } }).user.id };
}

async function insertScene(opts: {
  id: string;
  ownerId: string;
  presetId?: string;
  title?: string;
  parameters: Record<string, string | number | boolean> | string;
  status?: 'draft' | 'published' | 'archived_by_downgrade' | 'suspended';
  allowRemix?: 0 | 1;
}) {
  const paramsJson = typeof opts.parameters === 'string' ? opts.parameters : JSON.stringify(opts.parameters);
  await env.DB.prepare(
    `INSERT OR REPLACE INTO scenes (id, owner_id, preset_id, schema_version, title, parameters_json, corner_signature_mode, allow_remix, status, remix_count, created_at, updated_at)
     VALUES (?, ?, ?, 1, ?, ?, 'platform_badge', ?, ?, 0, '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z')`,
  )
    .bind(
      opts.id,
      opts.ownerId,
      opts.presetId ?? 'preset_3d_tilt',
      opts.title ?? 'Private Author Scene',
      paramsJson,
      opts.allowRemix ?? 1,
      opts.status ?? 'published',
    )
    .run();
}

describe('Scene Remix API Integration (E4-S3-T1, SPEC-009, TC-027..TC-029, TC-041)', () => {
  beforeAll(async () => {
    const testEnv = env as TestEnvWithMigrations;
    await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS);
  });

  it('TC-027 & TC-041: chặn guest 401; User B remix cảnh User A trả 201, xóa chuỗi cá nhân, giữ style, tăng remix_count và đọc lại qua GET /scenes/:id', async () => {
    await expectErr(await postRemix('scn_any'), 401, 'ERR_UNAUTHORIZED');

    const userA = await seedSession('remix_author_a', 'free');
    const userB = await seedSession('remix_remixer_b', 'free');
    await insertScene({
      id: 'scn_rmx_a1',
      ownerId: userA.userId,
      title: 'Minh Secret Portfolio',
      parameters: {
        headline: 'Minh Nguyen 0909-SECRET',
        roleTag: 'FOUNDER @ STEALTH',
        accentColor: '#00DDAA',
        lightIntensity: 1.25,
        tiltDepth: 0.4,
      },
    });

    const remixRes = await postRemix('scn_rmx_a1', userB.cookie);
    expect(remixRes.status).toBe(201);
    const body = (await remixRes.json()) as { remixedSceneDraft: { id: string | null } };
    expect(body).toMatchObject({
      requiresProToSave: false,
      remixedSceneDraft: {
        status: 'draft',
        title: '3D Glass Tilt Card',
        parameters: {
          headline: 'Design Engineer & Creative Builder',
          roleTag: 'AVAILABLE FOR Q4 PROJECTS',
          accentColor: '#00DDAA',
          lightIntensity: 1.25,
          tiltDepth: 0.4,
        },
      },
    });
    expect(body.remixedSceneDraft.id).toMatch(/^scn_/);

    const newId = body.remixedSceneDraft.id as string;
    expect(await queryOne('SELECT owner_id, status FROM scenes WHERE id = ?', newId)).toEqual({
      owner_id: userB.userId,
      status: 'draft',
    });
    expect(await queryOne('SELECT remix_count FROM scenes WHERE id = ?', 'scn_rmx_a1')).toEqual({
      remix_count: 1,
    });
    const linkSql =
      'SELECT source_scene_id, remixed_scene_id, remixer_user_id FROM scene_remixes WHERE remixed_scene_id = ?';
    expect(await queryOne(linkSql, newId)).toEqual({
      source_scene_id: 'scn_rmx_a1',
      remixed_scene_id: newId,
      remixer_user_id: userB.userId,
    });

    // TC-041: tác giả gốc thấy remixCount === 1 qua GET /api/v1/stage-profiles/me.
    const meRes = await sendJson('/api/v1/stage-profiles/me', 'GET', undefined, userA.cookie);
    const meA = (await meRes.json()) as { scenes: { sceneId: string; remixCount: number }[] };
    expect(meA.scenes.find((s) => s.sceneId === 'scn_rmx_a1')?.remixCount).toBe(1);

    const getNew = await sendJson(`/api/v1/scenes/${newId}`, 'GET', undefined, userB.cookie);
    expect(getNew.status).toBe(200);
    expect(await getNew.json()).toMatchObject({ id: newId, status: 'draft' });
  });

  it('TC-028 & TC-029: chặn 403 ERR_REMIX_DISABLED với chủ Pro tắt remix; Free remix mẫu Pro trả 200 id=null không ghi D1; Pro remix mẫu Pro trả 201', async () => {
    const proAuthor = await seedSession('remix_pro_author', 'pro');
    const freeRemixer = await seedSession('remix_free_user', 'free');
    const proRemixer = await seedSession('remix_pro_user', 'pro');

    await insertScene({
      id: 'scn_pro_locked',
      ownerId: proAuthor.userId,
      parameters: { headline: 'L', roleTag: 'P', accentColor: '#FF5500', lightIntensity: 1, tiltDepth: 0.5 },
      allowRemix: 0,
    });
    await expectErr(await postRemix('scn_pro_locked', proRemixer.cookie), 403, 'ERR_REMIX_DISABLED');
    expect(
      await queryOne('SELECT COUNT(*) as c FROM scene_remixes WHERE source_scene_id = ?', 'scn_pro_locked'),
    ).toEqual({ c: 0 });

    await insertScene({
      id: 'scn_pro_cube',
      ownerId: proAuthor.userId,
      presetId: 'preset_cube_showcase',
      title: 'Author Pro Cube',
      parameters: {
        primaryTitle: 'PRIVATE LAUNCH',
        secondaryMetric: 'SECRET $1M ARR',
        topBadge: 'INTERNAL',
        accentColor: '#3366FF',
        rimGlow: 1.2,
        spinSpeed: 1.1,
      },
    });

    // TC-029: Free remix mẫu Pro -> 200, id = null, requiresProToSave = true, 0 dòng ghi vào D1.
    const freeRes = await postRemix('scn_pro_cube', freeRemixer.cookie);
    expect(freeRes.status).toBe(200);
    expect(await freeRes.json()).toMatchObject({
      requiresProToSave: true,
      remixedSceneDraft: {
        id: null,
        parameters: { primaryTitle: 'LAUNCH V2.4 // ZERO LATENCY', accentColor: '#3366FF', rimGlow: 1.2 },
      },
    });
    expect(await queryOne('SELECT COUNT(*) as c FROM scenes WHERE owner_id = ?', freeRemixer.userId)).toEqual(
      { c: 0 },
    );
    expect(await queryOne('SELECT remix_count FROM scenes WHERE id = ?', 'scn_pro_cube')).toEqual({
      remix_count: 0,
    });

    // User C (Pro) remix cùng cảnh mẫu Pro -> 201, lưu D1 thành công.
    const proRes = await postRemix('scn_pro_cube', proRemixer.cookie);
    expect(proRes.status).toBe(201);
    const proBody = (await proRes.json()) as { remixedSceneDraft: { id: string | null } };
    expect(proBody).toMatchObject({ requiresProToSave: false });
    expect(proBody.remixedSceneDraft.id).toMatch(/^scn_/);
  });

  it('BR-006, BR-017, BR-034 & BR-052: chặn 404/409 và parse an toàn parameters_json hỏng/legacy', async () => {
    const owner = await seedSession('remix_guard_owner', 'free');
    const suspendedOwner = await seedSession('remix_suspended_owner', 'free');
    const caller = await seedSession('remix_guard_caller', 'pro');

    await env.DB.prepare("UPDATE users SET account_status = 'suspended' WHERE id = ?")
      .bind(suspendedOwner.userId)
      .run();
    const basePreset = await env.DB.prepare(
      'SELECT parameter_schema_json, hero_keyframe_json FROM scene_presets WHERE id = ?',
    )
      .bind('preset_3d_tilt')
      .first<{ parameter_schema_json: string; hero_keyframe_json: string }>();
    await env.DB.prepare(
      `INSERT OR REPLACE INTO scene_presets (id, slug, name_en, name_vi, category, tier, status, license_verified, license_source, schema_version, parameter_schema_json, hero_keyframe_json, created_at)
       VALUES ('preset_rmx_dep', 'preset-rmx-dep', 'Legacy', 'Legacy', 'profile-card', 'free', 'deprecated', 1, 'MIT', 1, ?, ?, '2026-12-01T00:00:00.000Z')`,
    )
      .bind(basePreset?.parameter_schema_json, basePreset?.hero_keyframe_json)
      .run();

    const p = { headline: 'A', roleTag: 'B', accentColor: '#FF5500', lightIntensity: 1, tiltDepth: 0.5 };
    await insertScene({ id: 'scn_rmx_draft', ownerId: owner.userId, parameters: p, status: 'draft' });
    await insertScene({ id: 'scn_rmx_susp', ownerId: owner.userId, parameters: p, status: 'suspended' });
    await insertScene({ id: 'scn_rmx_owner_susp', ownerId: suspendedOwner.userId, parameters: p });
    await insertScene({
      id: 'scn_rmx_dep',
      ownerId: owner.userId,
      presetId: 'preset_rmx_dep',
      parameters: p,
    });
    await insertScene({
      id: 'scn_rmx_free_pro_preset',
      ownerId: owner.userId,
      presetId: 'preset_cube_showcase',
      parameters: { primaryTitle: 'X' },
      allowRemix: 0,
    });

    for (const id of ['scn_rmx_draft', 'scn_rmx_susp', 'scn_rmx_owner_susp', 'scn_rmx_free_pro_preset']) {
      await expectErr(await postRemix(id, caller.cookie), 404, 'ERR_SCENE_NOT_FOUND');
    }
    await expectErr(await postRemix('scn_rmx_dep', caller.cookie), 409, 'ERR_PRESET_DEPRECATED');

    // Legacy/malformed parameters_json (null, nested object, JSON hỏng) không nổ 500 mà lọc sạch về defaultValue.
    for (const [id, rawJson, expectedAccent] of [
      ['scn_rmx_legacy', '{"headline":null,"nested":{"a":1},"accentColor":"#00AAFF"}', '#00AAFF'],
      ['scn_rmx_corrupt', '{bad-json', '#FF5500'],
    ] as const) {
      await insertScene({ id, ownerId: owner.userId, parameters: rawJson });
      const res = await postRemix(id, caller.cookie);
      expect(res.status).toBe(201);
      expect(await res.json()).toMatchObject({
        remixedSceneDraft: {
          parameters: { headline: 'Design Engineer & Creative Builder', accentColor: expectedAccent },
        },
      });
    }
  });
});
