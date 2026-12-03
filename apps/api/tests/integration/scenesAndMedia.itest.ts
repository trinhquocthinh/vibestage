/// <reference types="@cloudflare/vitest-plugin/types" />
import { applyD1Migrations, env, SELF } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApiApp } from '../../src/app.js';

interface TestEnvWithMigrations extends Env {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
}

const ORIGIN = 'https://vibestage-sit.toniboy.io.vn';
const PARAMS = {
  headline: 'Design Engineer & Creative Builder',
  roleTag: 'AVAILABLE FOR Q4 PROJECTS',
  accentColor: '#FF5500',
  lightIntensity: 0.95,
  tiltDepth: 0.75,
};

function makeWebp(seed: number): Uint8Array {
  const b = new Uint8Array(32);
  b.set([0x52, 0x49, 0x46, 0x46, 0x18, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x58], 0);
  b[24] = 1079 & 0xff;
  b[25] = 1079 >> 8;
  b[27] = 1079 & 0xff;
  b[28] = 1079 >> 8;
  b[31] = seed;
  return b;
}

function getScene(sceneId: string, cookie?: string) {
  return SELF.fetch(`${ORIGIN}/api/v1/scenes/${sceneId}`, cookie ? { headers: { cookie } } : undefined);
}

function sendJson(path: string, method: 'POST' | 'PATCH', body: unknown, cookie?: string) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (cookie) headers.cookie = cookie;
  return SELF.fetch(`${ORIGIN}${path}`, { method, headers, body: JSON.stringify(body) });
}

async function expectErr(res: Response, status: number, code: string) {
  expect(res.status).toBe(status);
  expect(((await res.json()) as { error: { code: string } }).error.code).toBe(code);
}

async function seedSession(userKey: string, plan: 'free' | 'pro' = 'free') {
  const res = await sendJson('/api/v1/dev/seed-session', 'POST', { userKey, plan });
  expect(res.status).toBe(200);
  const setCookie = res.headers.get('set-cookie') ?? '';
  const payload = (await res.json()) as { user: { id: string } };
  return { cookie: setCookie.split(';')[0] ?? '', userId: payload.user.id };
}

function patchPoster(sceneId: string, cookie: string, headline: string, bytes: Uint8Array, publish = false) {
  const form = new FormData();
  if (publish) form.set('targetStatus', 'published');
  form.set('parameters', JSON.stringify({ ...PARAMS, headline }));
  form.set('poster', new File([bytes], 'poster.webp', { type: 'image/webp' }));
  return SELF.fetch(`${ORIGIN}/api/v1/scenes/${sceneId}`, {
    method: 'PATCH',
    headers: { cookie },
    body: form,
  });
}

describe('Scenes Save/Publish & Media R2 Integration (E1-S1-T2)', () => {
  beforeAll(async () => {
    const testEnv = env as TestEnvWithMigrations;
    await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS);
    const base = await env.DB.prepare(
      'SELECT parameter_schema_json, hero_keyframe_json FROM scene_presets WHERE id = ?',
    )
      .bind('preset_3d_tilt')
      .first<{ parameter_schema_json: string; hero_keyframe_json: string }>();

    const sql = `INSERT OR REPLACE INTO scene_presets (id, slug, name_en, name_vi, category, tier, status,
      license_verified, license_source, schema_version, parameter_schema_json, hero_keyframe_json, created_at)
      VALUES (?, ?, ?, ?, 'profile-card', ?, ?, 1, 'MIT', 1, ?, ?, '2026-11-29T00:00:00.000Z')`;
    for (const [id, tier, status] of [
      ['preset_pro_1', 'pro', 'active'],
      ['preset_dep_1', 'free', 'deprecated'],
    ] as const) {
      await env.DB.prepare(sql)
        .bind(
          id,
          id.replace(/_/g, '-'),
          id,
          id,
          tier,
          status,
          base?.parameter_schema_json,
          base?.hero_keyframe_json,
        )
        .run();
    }
  });

  it('BR-018, BR-015 & TC-046: chặn guest 401, bỏ qua ownerId giả, chặn free dùng pro và xử lý deprecated', async () => {
    const guestBody = { presetId: 'preset_3d_tilt', title: 'G', parameters: PARAMS };
    expect((await sendJson('/api/v1/scenes', 'POST', guestBody)).status).toBe(401);

    const memberA = await seedSession('member_a', 'free');
    const forgedBody = {
      ownerId: 'usr_forged',
      presetId: 'preset_3d_tilt',
      title: 'Bound',
      parameters: PARAMS,
    };
    const forged = await sendJson('/api/v1/scenes', 'POST', forgedBody, memberA.cookie);
    expect(forged.status).toBe(201);
    expect(((await forged.json()) as { ownerId: string }).ownerId).toBe(memberA.userId);

    const proPayload = { presetId: 'preset_pro_1', title: 'Pro', parameters: PARAMS };
    await expectErr(
      await sendJson('/api/v1/scenes', 'POST', proPayload, memberA.cookie),
      403,
      'ERR_PRO_PLAN_REQUIRED',
    );
    const depPayload = { presetId: 'preset_dep_1', title: 'Dep', parameters: PARAMS };
    await expectErr(
      await sendJson('/api/v1/scenes', 'POST', depPayload, memberA.cookie),
      409,
      'ERR_PRESET_DEPRECATED',
    );

    await env.DB.prepare(
      `INSERT INTO scenes (id, owner_id, preset_id, schema_version, title, parameters_json, status, created_at, updated_at)
       VALUES ('scn_legacy_dep', ?, 'preset_dep_1', 1, 'Legacy', ?, 'draft', '2026-11-29T00:00:00.000Z', '2026-11-29T00:00:00.000Z')`,
    )
      .bind(memberA.userId, JSON.stringify(PARAMS))
      .run();
    expect(
      (await sendJson('/api/v1/scenes/scn_legacy_dep', 'PATCH', { title: 'Ok' }, memberA.cookie)).status,
    ).toBe(200);
  });

  it('TC-017, TC-018, TC-019 & TR-4: công bố WebP lên R2, phục vụ /media/*, dọn key cũ và kiểm quyền sở hữu', async () => {
    const memberA = await seedSession('owner_pub', 'free');
    const memberB = await seedSession('other_user', 'free');
    const created = (await (
      await sendJson(
        '/api/v1/scenes',
        'POST',
        { presetId: 'preset_3d_tilt', title: 'Pub', parameters: PARAMS },
        memberA.cookie,
      )
    ).json()) as { id: string };

    // TC-018: chuyển published thiếu poster -> 422 ERR_POSTER_REQUIRED, DB giữ draft.
    await expectErr(
      await sendJson(`/api/v1/scenes/${created.id}`, 'PATCH', { targetStatus: 'published' }, memberA.cookie),
      422,
      'ERR_POSTER_REQUIRED',
    );
    const row = await env.DB.prepare('SELECT status FROM scenes WHERE id = ?')
      .bind(created.id)
      .first<{ status: string }>();
    expect(row?.status).toBe('draft');

    // TC-017: PATCH multipart WebP hợp lệ -> 200 published & GET /media/* đúng bytes + headers + 304.
    const webp1 = makeWebp(11);
    const pubRes1 = await patchPoster(created.id, memberA.cookie, 'Live 1', webp1, true);
    expect(pubRes1.status).toBe(200);
    const pub1 = (await pubRes1.json()) as { status: string; poster: { url: string; r2Key: string } };
    expect(pub1.status).toBe('published');

    const mediaRes = await SELF.fetch(`${ORIGIN}${pub1.poster.url}`);
    expect([mediaRes.status, mediaRes.headers.get('content-type')]).toEqual([200, 'image/webp']);
    expect(mediaRes.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect([
      mediaRes.headers.get('x-content-type-options'),
      mediaRes.headers.get('content-security-policy'),
    ]).toEqual(['nosniff', "default-src 'none'"]);
    const etag = mediaRes.headers.get('etag') ?? '';
    expect(new Uint8Array(await mediaRes.arrayBuffer())).toEqual(webp1);
    expect(
      (await SELF.fetch(`${ORIGIN}${pub1.poster.url}`, { headers: { 'if-none-match': etag } })).status,
    ).toBe(304);

    // TR-4 & TC-019: dọn R2 cũ; thu hồi về draft không cần poster; chặn traversal; chặn user khác & suspended.
    expect((await patchPoster(created.id, memberA.cookie, 'Live 2', makeWebp(22))).status).toBe(200);
    expect(await env.MEDIA_BUCKET.get(pub1.poster.r2Key)).toBeNull();

    // GET /api/v1/scenes/:sceneId (SPEC-006): 401 guest, 403 non-owner, 404 missing, 200 owner.
    expect((await getScene(created.id)).status).toBe(401);
    await expectErr(await getScene(created.id, memberB.cookie), 403, 'ERR_FORBIDDEN_NOT_OWNER');
    await expectErr(await getScene('scn_does_not_exist', memberA.cookie), 404, 'ERR_SCENE_NOT_FOUND');
    const getOwnRes = await getScene(created.id, memberA.cookie);
    expect(getOwnRes.status).toBe(200);
    const ownScene = (await getOwnRes.json()) as {
      id: string;
      status: string;
      poster: { url: string } | null;
    };
    expect([ownScene.id, ownScene.status]).toEqual([created.id, 'published']);
    expect(ownScene.poster?.url).toMatch(/^\/media\/posters\//);

    // TC-019: PATCH { targetStatus: 'draft' } không cần poster trả status = 'draft'.
    const unpubRes = await sendJson(
      `/api/v1/scenes/${created.id}`,
      'PATCH',
      { targetStatus: 'draft' },
      memberA.cookie,
    );
    expect(unpubRes.status).toBe(200);
    expect(((await unpubRes.json()) as { status: string }).status).toBe('draft');

    expect((await createApiApp().fetch(new Request(`${ORIGIN}/media/../secret`), env)).status).toBe(404);
    expect((await SELF.fetch(`${ORIGIN}/media/posters/..%2fsecret`)).status).toBe(404);
    await expectErr(
      await sendJson(`/api/v1/scenes/${created.id}`, 'PATCH', { title: 'Hijack' }, memberB.cookie),
      403,
      'ERR_FORBIDDEN_NOT_OWNER',
    );
    await env.DB.prepare("UPDATE scenes SET status = 'suspended' WHERE id = ?").bind(created.id).run();
    await expectErr(
      await sendJson(`/api/v1/scenes/${created.id}`, 'PATCH', { title: 'Locked' }, memberA.cookie),
      403,
      'ERR_RESOURCE_SUSPENDED',
    );
  });

  it('chặn title toàn khoảng trắng (400) và poster vượt ngưỡng 5 MB (413) qua multipart', async () => {
    const member = await seedSession('guard_user', 'free');
    const createdRes = await sendJson(
      '/api/v1/scenes',
      'POST',
      { presetId: 'preset_3d_tilt', title: 'Guard', parameters: PARAMS },
      member.cookie,
    );
    const created = (await createdRes.json()) as { id: string };

    const blankTitleForm = new FormData();
    blankTitleForm.set('title', '   ');
    await expectErr(
      await SELF.fetch(`${ORIGIN}/api/v1/scenes/${created.id}`, {
        method: 'PATCH',
        headers: { cookie: member.cookie },
        body: blankTitleForm,
      }),
      400,
      'ERR_BAD_REQUEST',
    );
    await expectErr(
      await patchPoster(created.id, member.cookie, 'Too Big', new Uint8Array(5_242_881)),
      413,
      'ERR_MEDIA_TOO_LARGE',
    );
  });
});
