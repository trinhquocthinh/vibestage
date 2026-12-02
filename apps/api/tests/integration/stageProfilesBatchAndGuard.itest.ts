/// <reference types="@cloudflare/vitest-plugin/types" />
import { applyD1Migrations, env, SELF } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';

interface TestEnvWithMigrations extends Env {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
}

const ORIGIN = 'https://vibestage-sit.toniboy.io.vn';
const ME_PATH = '/api/v1/stage-profiles/me';
const PARAMS_JSON = JSON.stringify({ headline: 'Hello', accentColor: '#FF5500' });

function sendJson(path: string, method: 'POST' | 'PUT', body: unknown, cookie?: string) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (cookie) headers.cookie = cookie;
  return SELF.fetch(`${ORIGIN}${path}`, { method, headers, body: JSON.stringify(body) });
}

async function seedSession(userKey: string, plan: 'free' | 'pro') {
  const res = await sendJson('/api/v1/dev/seed-session', 'POST', { userKey, plan });
  expect(res.status).toBe(200);
  const cookie = (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  const payload = (await res.json()) as { user: { id: string } };
  return { cookie, userId: payload.user.id };
}

async function insertScene(id: string, ownerId: string, presetId = 'preset_3d_tilt') {
  await env.DB.prepare(
    `INSERT OR REPLACE INTO scenes (id, owner_id, preset_id, schema_version, title, parameters_json, status, remix_count, created_at, updated_at)
     VALUES (?, ?, ?, 1, ?, ?, 'published', 0, '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z')`,
  )
    .bind(id, ownerId, presetId, `Scene ${id}`, PARAMS_JSON)
    .run();
}

describe('StageProfiles BR-015, BR-017 & D1 Batch Limit Integration (E4-S1-T1b)', () => {
  beforeAll(async () => {
    const testEnv = env as TestEnvWithMigrations;
    await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS);
    const basePreset = await env.DB.prepare(
      'SELECT parameter_schema_json, hero_keyframe_json FROM scene_presets WHERE id = ?',
    )
      .bind('preset_3d_tilt')
      .first<{ parameter_schema_json: string; hero_keyframe_json: string }>();
    await env.DB.prepare(
      `INSERT OR REPLACE INTO scene_presets (id, slug, name_en, name_vi, category, tier, status,
        license_verified, license_source, schema_version, parameter_schema_json, hero_keyframe_json, created_at)
       VALUES ('preset_stage_pro', 'preset-stage-pro', 'Pro', 'Pro', 'profile-card', 'pro', 'active', 1, 'MIT', 1, ?, ?, '2026-12-01T00:00:00.000Z')`,
    )
      .bind(basePreset?.parameter_schema_json, basePreset?.hero_keyframe_json)
      .run();
  });

  it('BR-017 & BR-015: bảo toàn khối archived_by_downgrade khi user free cập nhật hồ sơ và chặn gắn cảnh mẫu pro', async () => {
    const freeU = await seedSession('stage_archived_keep', 'free');
    await insertScene('scn_keep_1', freeU.userId);
    await insertScene('scn_keep_arch', freeU.userId);
    await insertScene('scn_keep_pro_tier', freeU.userId, 'preset_stage_pro');

    const created = (await (
      await sendJson(
        ME_PATH,
        'PUT',
        {
          handle: 'keep-arch',
          displayName: 'Keep',
          targetStatus: 'published',
          blocks: [{ sceneId: 'scn_keep_1', gridSpan: '1x1', orderIndex: 0, targetUrl: null }],
        },
        freeU.cookie,
      )
    ).json()) as { id: string };

    await env.DB.prepare(
      `INSERT INTO stage_blocks (id, profile_id, scene_id, grid_span, order_index, target_url, status, created_at)
       VALUES ('blk_arch_1', ?, 'scn_keep_arch', '2x2', 5, 'https://github.com/minh', 'archived_by_downgrade', '2026-12-01T00:00:00.000Z')`,
    )
      .bind(created.id)
      .run();

    // Cập nhật displayName của user free: khối archived_by_downgrade không được bị xóa mất.
    const renameRes = await sendJson(
      ME_PATH,
      'PUT',
      {
        handle: 'keep-arch',
        displayName: 'Keep Renamed',
        targetStatus: 'published',
        blocks: [{ sceneId: 'scn_keep_1', gridSpan: '1x1', orderIndex: 0, targetUrl: null }],
      },
      freeU.cookie,
    );
    expect(renameRes.status).toBe(200);
    const archivedRow = await env.DB.prepare('SELECT id, status FROM stage_blocks WHERE id = ?')
      .bind('blk_arch_1')
      .first<{ id: string; status: string }>();
    expect(archivedRow).toEqual({ id: 'blk_arch_1', status: 'archived_by_downgrade' });

    // BR-015: user free không được gắn cảnh published đang dùng mẫu pro.
    const proTierRes = await sendJson(
      ME_PATH,
      'PUT',
      {
        handle: 'keep-arch',
        displayName: 'Pro Tier',
        targetStatus: 'published',
        blocks: [{ sceneId: 'scn_keep_pro_tier', gridSpan: '1x1', orderIndex: 0, targetUrl: null }],
      },
      freeU.cookie,
    );
    expect(proTierRes.status).toBe(403);
    expect(((await proTierRes.json()) as { error: { code: string } }).error.code).toBe(
      'ERR_PRO_PLAN_REQUIRED',
    );
  });

  it('chia lô D1 dưới trần 100 biến: thành viên pro lưu thành công 15 khối trong một yêu cầu PUT /me', async () => {
    const proU = await seedSession('stage_pro_15', 'pro');
    const blocks15 = [];
    for (let i = 0; i < 15; i += 1) {
      const id = `scn_p15_${i}`;
      await insertScene(id, proU.userId, 'preset_stage_pro');
      blocks15.push({ sceneId: id, gridSpan: '1x1', orderIndex: i, targetUrl: null });
    }

    const res = await sendJson(
      ME_PATH,
      'PUT',
      { handle: 'pro-fifteen', displayName: 'Pro 15', targetStatus: 'published', blocks: blocks15 },
      proU.cookie,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { blocks: { sceneId: string; status: string }[] };
    expect(body.blocks).toHaveLength(15);
    expect(body.blocks.every((item) => item.status === 'published')).toBe(true);
  });
});
