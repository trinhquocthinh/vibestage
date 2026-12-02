/// <reference types="@cloudflare/vitest-plugin/types" />
import { applyD1Migrations, env, SELF } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';

interface TestEnvWithMigrations extends Env {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
}

const ORIGIN = 'https://vibestage-sit.toniboy.io.vn';
const ME_PATH = '/api/v1/stage-profiles/me';
const PARAMS_JSON = JSON.stringify({ headline: 'Hello', accentColor: '#FF5500' });

function makeWebp(seed: number): Uint8Array {
  const b = new Uint8Array(32);
  b.set([0x52, 0x49, 0x46, 0x46, 0x18, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x58], 0);
  b[24] = 1199 & 0xff;
  b[25] = 1199 >> 8;
  b[27] = 629 & 0xff;
  b[28] = 629 >> 8;
  b[31] = seed;
  return b;
}

function sendJson(path: string, method: 'GET' | 'POST' | 'PUT', body?: unknown, cookie?: string) {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (cookie) headers.cookie = cookie;
  return SELF.fetch(`${ORIGIN}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

const putProfile = (body: unknown, cookie?: string) => sendJson(ME_PATH, 'PUT', body, cookie);

async function expectErr(res: Response, status: number, code: string) {
  expect(res.status).toBe(status);
  expect(((await res.json()) as { error: { code: string } }).error.code).toBe(code);
}

async function seedSession(userKey: string, plan: 'free' | 'pro' = 'free') {
  const res = await sendJson('/api/v1/dev/seed-session', 'POST', { userKey, plan });
  expect(res.status).toBe(200);
  const cookie = (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  const payload = (await res.json()) as { user: { id: string } };
  return { cookie, userId: payload.user.id };
}

async function insertScene(
  id: string,
  ownerId: string,
  status: 'draft' | 'published' | 'archived_by_downgrade' | 'suspended' = 'published',
  presetId = 'preset_3d_tilt',
) {
  await env.DB.prepare(
    `INSERT OR REPLACE INTO scenes (id, owner_id, preset_id, schema_version, title, parameters_json, status, remix_count, created_at, updated_at)
     VALUES (?, ?, ?, 1, ?, ?, ?, 0, '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z')`,
  )
    .bind(id, ownerId, presetId, `Scene ${id}`, PARAMS_JSON, status)
    .run();
}

const block = (sceneId: string, orderIndex = 0, targetUrl: string | null = null, gridSpan = '1x1') => ({
  sceneId,
  gridSpan,
  orderIndex,
  targetUrl,
});

describe('StageProfiles GET/PUT /me Integration (E4-S1-T1b, TC-020..TC-023, TC-047)', () => {
  beforeAll(async () => {
    const testEnv = env as TestEnvWithMigrations;
    await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS);
  });

  it('BR-018: chặn guest 401, chặn user suspended 403 ERR_ACCOUNT_SUSPENDED và bỏ qua ownerId/plan giả', async () => {
    expect((await sendJson(ME_PATH, 'GET')).status).toBe(401);
    expect(
      (await putProfile({ handle: 'guest-stage', displayName: 'G', targetStatus: 'draft', blocks: [] }))
        .status,
    ).toBe(401);

    const suspended = await seedSession('stage_suspended_user', 'free');
    await env.DB.prepare("UPDATE users SET account_status = 'suspended' WHERE id = ?")
      .bind(suspended.userId)
      .run();
    await expectErr(
      await sendJson(ME_PATH, 'GET', undefined, suspended.cookie),
      403,
      'ERR_ACCOUNT_SUSPENDED',
    );

    const freeUser = await seedSession('stage_forged_body', 'free');
    const forgedRes = await putProfile(
      {
        ownerId: 'usr_forged',
        subscriptionPlan: 'pro',
        handle: 'forged-check',
        displayName: 'Forged Check',
        hideFooterBadge: true,
        targetStatus: 'draft',
        blocks: [],
      },
      freeUser.cookie,
    );
    expect(forgedRes.status).toBe(200);
    const saved = (await forgedRes.json()) as { ownerId: string; hideFooterBadge: boolean };
    expect(saved).toMatchObject({ ownerId: freeUser.userId, hideFooterBadge: false });
  });

  it('TC-020, TC-021 & TC-023: lưu/công bố hồ sơ, đọc GET /me, chặn handle trùng/dự trữ/thu hồi và URL độc hại', async () => {
    const userA = await seedSession('stage_user_a', 'free');
    const userB = await seedSession('stage_user_b', 'free');
    await insertScene('scn_a1', userA.userId, 'published');
    await insertScene('scn_a2', userA.userId, 'published');
    await insertScene('scn_b1', userB.userId, 'published');
    await env.DB.prepare(
      `INSERT INTO scene_posters (scene_id, r2_key, content_hash, width, height, updated_at)
       VALUES ('scn_a1', 'posters/scn_a1/p1.webp', 'p1', 1080, 1080, '2026-12-01T00:00:00.000Z')`,
    ).run();
    await env.DB.prepare(
      `INSERT INTO scene_remixes (id, source_scene_id, remixed_scene_id, remixer_user_id, created_at)
       VALUES ('rmx_1', 'scn_a1', 'scn_b1', ?, '2026-12-01T00:00:00.000Z')`,
    )
      .bind(userB.userId)
      .run();

    // TC-020: PUT thành công -> GET /me trả đúng profile, profileViews, scenes kèm remixCount & posterUrl.
    const putRes = await putProfile(
      {
        handle: 'minh-design',
        displayName: 'Minh Nguyen',
        bio: 'Interactive 3D',
        targetStatus: 'published',
        blocks: [block('scn_a1', 0, 'https://github.com/minh', '2x1'), block('scn_a2', 1)],
      },
      userA.cookie,
    );
    expect(putRes.status).toBe(200);

    const me = (await (await sendJson(ME_PATH, 'GET', undefined, userA.cookie)).json()) as {
      profile: { handle: string; status: string; blocks: unknown[] };
      profileViews: number;
      scenes: { sceneId: string; remixCount: number; posterUrl: string | null }[];
    };
    expect(me.profile).toMatchObject({ handle: 'minh-design', status: 'published' });
    expect(me.profile.blocks).toHaveLength(2);
    expect(me.profileViews).toBe(0);
    expect(me.scenes.find((s) => s.sceneId === 'scn_a1')).toMatchObject({
      remixCount: 1,
      posterUrl: '/media/posters/scn_a1/p1.webp',
    });

    // TC-021: trùng handle khác chủ (case-insensitive), từ khóa dự trữ và revoked_handles.
    await env.DB.prepare(
      `INSERT INTO revoked_handles (handle, previous_profile_id, reason, revoked_by_admin_email, created_at)
       VALUES ('brand-x', 'prf_old', 'Trademark', 'admin@vibestage.dev', '2026-12-01T00:00:00.000Z')`,
    ).run();
    for (const [handle, code] of [
      ['MINH-DESIGN', 'ERR_HANDLE_RESERVED_OR_TAKEN'],
      ['Studio', 'ERR_HANDLE_RESERVED_OR_TAKEN'],
      ['BRAND-X', 'ERR_HANDLE_REVOKED'],
    ] as const) {
      await expectErr(
        await putProfile({ handle, displayName: 'B', targetStatus: 'draft', blocks: [] }, userB.cookie),
        409,
        code,
      );
    }

    // TC-023: URL độc hại -> 422 và D1 giữ nguyên không bị ghi đè.
    await expectErr(
      await putProfile(
        {
          handle: 'minh-design',
          displayName: 'Should Not Save',
          targetStatus: 'published',
          blocks: [block('scn_a1', 0, 'javascript:alert(1)')],
        },
        userA.cookie,
      ),
      422,
      'ERR_UNSAFE_TARGET_URL',
    );
    const row = await env.DB.prepare('SELECT display_name FROM stage_profiles WHERE owner_id = ?')
      .bind(userA.userId)
      .first<{ display_name: string }>();
    expect(row?.display_name).toBe('Minh Nguyen');
  });

  it('TC-022, TC-047, kiểm tra sở hữu/trạng thái cảnh và upload multipart ogPosterBlob lên R2', async () => {
    const userQ = await seedSession('stage_quota_user', 'free');
    const userOther = await seedSession('stage_other_owner', 'free');
    for (const id of ['scn_q1', 'scn_q2', 'scn_q3', 'scn_q4']) {
      await insertScene(id, userQ.userId, 'published');
    }
    await insertScene('scn_q_draft', userQ.userId, 'draft');
    await insertScene('scn_q_arch', userQ.userId, 'archived_by_downgrade');
    await insertScene('scn_q_susp', userQ.userId, 'suspended');
    await insertScene('scn_other_1', userOther.userId, 'published');

    const three = [block('scn_q1', 0), block('scn_q2', 1), block('scn_q3', 2)];
    const base = { handle: 'quota-stage', displayName: 'Quota', targetStatus: 'published' as const };
    expect((await putProfile({ ...base, blocks: three }, userQ.cookie)).status).toBe(200);

    // Hạ trần động free xuống 2 trong D1: bảo lưu 3 khối OK, thêm khối 4 -> 403, hạ xuống 2 rồi tăng lại 3 -> 403.
    await env.DB.prepare("UPDATE quota_policies SET max_active_stage_blocks = 2 WHERE plan = 'free'").run();
    try {
      expect((await putProfile({ ...base, blocks: three }, userQ.cookie)).status).toBe(200);
      await expectErr(
        await putProfile({ ...base, blocks: [...three, block('scn_q4', 3)] }, userQ.cookie),
        403,
        'ERR_STAGE_BLOCK_QUOTA_EXCEEDED',
      );
      expect((await putProfile({ ...base, blocks: three.slice(0, 2) }, userQ.cookie)).status).toBe(200);
      await expectErr(
        await putProfile({ ...base, blocks: three }, userQ.cookie),
        403,
        'ERR_STAGE_BLOCK_QUOTA_EXCEEDED',
      );
    } finally {
      await env.DB.prepare("UPDATE quota_policies SET max_active_stage_blocks = 3 WHERE plan = 'free'").run();
    }

    for (const [sceneId, status, code] of [
      ['scn_other_1', 403, 'ERR_FORBIDDEN_NOT_OWNER'],
      ['scn_q_draft', 422, 'ERR_INVALID_SCENE_PARAMETER'],
      ['scn_q_arch', 403, 'ERR_PRO_PLAN_REQUIRED'],
      ['scn_q_susp', 403, 'ERR_RESOURCE_SUSPENDED'],
    ] as const) {
      await expectErr(await putProfile({ ...base, blocks: [block(sceneId, 0)] }, userQ.cookie), status, code);
    }

    // Upload multipart ogPosterBlob lên R2, đọc qua /media/* và dọn key cũ khi thay mới.
    const sendMultipart = (seed: number) => {
      const form = new FormData();
      form.set(
        'payload',
        JSON.stringify({ ...base, displayName: `OG ${seed}`, blocks: [block('scn_q1', 0)] }),
      );
      form.set('ogPosterBlob', new File([makeWebp(seed)], 'og.webp', { type: 'image/webp' }));
      return SELF.fetch(`${ORIGIN}${ME_PATH}`, {
        method: 'PUT',
        headers: { cookie: userQ.cookie },
        body: form,
      });
    };
    const up1 = await sendMultipart(10);
    expect(up1.status).toBe(200);
    const body1 = (await up1.json()) as { ogPosterR2Key: string; ogPosterUrl: string };
    expect(body1.ogPosterR2Key).toMatch(/^og-posters\/.+\.webp$/);
    expect((await SELF.fetch(`${ORIGIN}${body1.ogPosterUrl}`)).status).toBe(200);

    expect((await sendMultipart(20)).status).toBe(200);
    expect(await env.MEDIA_BUCKET.get(body1.ogPosterR2Key)).toBeNull();

    // Khóa hồ sơ suspended -> 403 ERR_RESOURCE_SUSPENDED.
    await env.DB.prepare("UPDATE stage_profiles SET status = 'suspended' WHERE owner_id = ?")
      .bind(userQ.userId)
      .run();
    await expectErr(
      await putProfile(
        { handle: 'quota-stage', displayName: 'Locked', targetStatus: 'draft', blocks: [] },
        userQ.cookie,
      ),
      403,
      'ERR_RESOURCE_SUSPENDED',
    );
  });
});
