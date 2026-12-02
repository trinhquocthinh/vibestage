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
  b.set([1199 & 0xff, 1199 >> 8, 0, 629 & 0xff, 629 >> 8, 0, 0, seed], 24);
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

function putProfileMultipart(body: unknown, cookie: string, seed = 1) {
  const form = new FormData();
  form.set('payload', JSON.stringify(body));
  form.set('ogPosterBlob', new File([makeWebp(seed)], 'og.webp', { type: 'image/webp' }));
  return SELF.fetch(`${ORIGIN}${ME_PATH}`, { method: 'PUT', headers: { cookie }, body: form });
}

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
) {
  await env.DB.prepare(
    "INSERT OR REPLACE INTO scenes (id, owner_id, preset_id, schema_version, title, parameters_json, status, remix_count, created_at, updated_at) VALUES (?, ?, 'preset_3d_tilt', 1, ?, ?, ?, 0, '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z')",
  )
    .bind(id, ownerId, `Scene ${id}`, PARAMS_JSON, status)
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
    const guestBody = { handle: 'guest-stage', displayName: 'G', targetStatus: 'draft', blocks: [] };
    expect((await putProfile(guestBody)).status).toBe(401);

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
    const forgedPayload = {
      ownerId: 'usr_forged',
      subscriptionPlan: 'pro',
      handle: 'forged-check',
      displayName: 'Forged',
      hideFooterBadge: true,
      targetStatus: 'draft',
      blocks: [],
    };
    const forgedRes = await putProfile(forgedPayload, freeUser.cookie);
    expect(forgedRes.status).toBe(200);
    expect(await forgedRes.json()).toMatchObject({ ownerId: freeUser.userId, hideFooterBadge: false });
  });

  it('TC-020, TC-021 & TC-023: lưu/công bố hồ sơ, đọc GET /me, chặn handle trùng/dự trữ/thu hồi và URL độc hại', async () => {
    const userA = await seedSession('stage_user_a', 'free');
    const userB = await seedSession('stage_user_b', 'free');
    await Promise.all([
      insertScene('scn_a1', userA.userId),
      insertScene('scn_a2', userA.userId),
      insertScene('scn_b1', userB.userId),
    ]);
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO scene_posters (scene_id, r2_key, content_hash, width, height, updated_at) VALUES ('scn_a1', 'posters/scn_a1/p1.webp', 'p1', 1080, 1080, '2026-12-01T00:00:00.000Z')",
      ),
      env.DB.prepare(
        "INSERT INTO scene_remixes (id, source_scene_id, remixed_scene_id, remixer_user_id, created_at) VALUES ('rmx_1', 'scn_a1', 'scn_b1', ?, '2026-12-01T00:00:00.000Z')",
      ).bind(userB.userId),
    ]);

    // TC-020: PUT multipart thành công -> GET /me trả đúng profile, profileViews, scenes kèm remixCount & posterUrl.
    const minhPayload = {
      handle: 'minh-design',
      displayName: 'Minh Nguyen',
      bio: 'Interactive 3D',
      targetStatus: 'published' as const,
      blocks: [block('scn_a1', 0, 'https://github.com/minh', '2x1'), block('scn_a2', 1)],
    };
    expect((await putProfileMultipart(minhPayload, userA.cookie, 1)).status).toBe(200);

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

    await env.DB.prepare(
      "INSERT INTO revoked_handles (handle, previous_profile_id, reason, revoked_by_admin_email, created_at) VALUES ('brand-x', 'prf_old', 'Trademark', 'admin@vibestage.dev', '2026-12-01T00:00:00.000Z')",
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

    await expectErr(
      await putProfile(
        {
          ...minhPayload,
          displayName: 'Should Not Save',
          blocks: [block('scn_a1', 0, 'javascript:alert(1)')],
        },
        userA.cookie,
      ),
      422,
      'ERR_UNSAFE_TARGET_URL',
    );
    expect(
      (
        await env.DB.prepare('SELECT display_name FROM stage_profiles WHERE owner_id = ?')
          .bind(userA.userId)
          .first<{ display_name: string }>()
      )?.display_name,
    ).toBe('Minh Nguyen');
  });

  it('TC-022, TC-047, kiểm tra sở hữu/trạng thái cảnh và upload multipart ogPosterBlob lên R2', async () => {
    const userQ = await seedSession('stage_quota_user', 'free');
    const userOther = await seedSession('stage_other_owner', 'free');
    for (const id of ['scn_q1', 'scn_q2', 'scn_q3', 'scn_q4'])
      await insertScene(id, userQ.userId, 'published');
    for (const [id, st] of [
      ['scn_q_draft', 'draft'],
      ['scn_q_arch', 'archived_by_downgrade'],
      ['scn_q_susp', 'suspended'],
    ] as const) {
      await insertScene(id, userQ.userId, st);
    }
    await insertScene('scn_other_1', userOther.userId, 'published');

    const three = [block('scn_q1', 0), block('scn_q2', 1), block('scn_q3', 2)];
    const base = { handle: 'quota-stage', displayName: 'Quota', targetStatus: 'published' as const };
    expect((await putProfileMultipart({ ...base, blocks: three }, userQ.cookie, 2)).status).toBe(200);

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

    const up1 = await putProfileMultipart(
      { ...base, displayName: 'OG 10', blocks: [block('scn_q1', 0)] },
      userQ.cookie,
      10,
    );
    expect(up1.status).toBe(200);
    const body1 = (await up1.json()) as { ogPosterR2Key: string; ogPosterUrl: string };
    expect(body1.ogPosterR2Key).toMatch(/^og-posters\/.+\.webp$/);
    expect((await SELF.fetch(`${ORIGIN}${body1.ogPosterUrl}`)).status).toBe(200);

    const up2 = await putProfileMultipart(
      { ...base, displayName: 'OG 20', blocks: [block('scn_q1', 0)] },
      userQ.cookie,
      20,
    );
    expect(up2.status).toBe(200);
    expect(await env.MEDIA_BUCKET.get(body1.ogPosterR2Key)).toBeNull();
  });
});
