/// <reference types="@cloudflare/vitest-plugin/types" />
import { ScenePresetSummarySchema } from '@vibestage/contracts';
import { applyD1Migrations, env, SELF } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApiApp } from '../../src/app.js';

interface TestEnvWithMigrations extends Env {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
}

const ORIGIN = 'https://vibestage-sit.toniboy.io.vn';
const BATCH1_PRESET_IDS = [
  'preset_3d_tilt',
  'preset_glitch_type',
  'preset_polaroid_film',
  'preset_cube_showcase',
  'preset_win95_card',
  'preset_variable_font',
  'preset_conway_life',
  'preset_flip_card',
];

describe('Scene Presets Catalog & Dev Seed Session Integration (E1-S1-T2 / E3-S3-T4)', () => {
  beforeAll(async () => {
    const testEnv = env as TestEnvWithMigrations;
    await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS);
    const base = await env.DB.prepare(
      'SELECT parameter_schema_json, hero_keyframe_json FROM scene_presets WHERE id = ?',
    )
      .bind('preset_3d_tilt')
      .first<{ parameter_schema_json: string; hero_keyframe_json: string }>();

    // Migration đã nạp đủ 8 mẫu Đợt 1 (5 free, 3 pro); chỉ thêm 2 deprecated + 1 unverified để kiểm lọc BR-004.
    const rows = [
      ['preset_dep_1', 'free', 'deprecated', 1],
      ['preset_dep_2', 'pro', 'deprecated', 1],
      ['preset_unverified', 'free', 'active', 0],
    ] as const;

    const sql = `INSERT OR REPLACE INTO scene_presets (id, slug, name_en, name_vi, category, tier, status,
      license_verified, license_source, schema_version, parameter_schema_json, hero_keyframe_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'MIT', 1, ?, ?, '2026-11-29T00:00:00.000Z')`;
    for (const [id, tier, status, verified] of rows) {
      const cat = tier === 'pro' ? 'product-launch' : 'profile-card';
      await env.DB.prepare(sql)
        .bind(
          id,
          id.replace(/_/g, '-'),
          id,
          id,
          cat,
          tier,
          status,
          verified,
          base?.parameter_schema_json,
          base?.hero_keyframe_json,
        )
        .run();
    }
  });

  it('TC-001 & TC-002: GET /api/v1/scene-presets trả đủ 8 mẫu Đợt 1 thật từ D1 (5 free + 3 pro), lọc tier và chặn query sai', async () => {
    const allRes = await SELF.fetch(`${ORIGIN}/api/v1/scene-presets`);
    const allBody = (await allRes.json()) as { items: Array<{ id: string; tier: string }> };
    expect(allRes.status).toBe(200);
    expect(allBody.items).toHaveLength(8);
    expect(new Set(allBody.items.map((i) => i.id))).toEqual(new Set(BATCH1_PRESET_IDS));
    expect(allBody.items.every((item) => ScenePresetSummarySchema.safeParse(item).success)).toBe(true);
    expect(allBody.items.some((i) => i.id === 'preset_dep_1' || i.id === 'preset_unverified')).toBe(false);

    const freeRes = await SELF.fetch(`${ORIGIN}/api/v1/scene-presets?tier=free`);
    const freeBody = (await freeRes.json()) as { items: Array<{ tier: string }> };
    expect(freeRes.status).toBe(200);
    expect(freeBody.items).toHaveLength(5);
    expect(freeBody.items.every((i) => i.tier === 'free')).toBe(true);

    const proRes = await SELF.fetch(`${ORIGIN}/api/v1/scene-presets?tier=pro`);
    const proBody = (await proRes.json()) as { items: Array<{ tier: string }> };
    expect(proRes.status).toBe(200);
    expect(proBody.items).toHaveLength(3);
    expect(proBody.items.every((i) => i.tier === 'pro')).toBe(true);

    const invalidRes = await SELF.fetch(`${ORIGIN}/api/v1/scene-presets?tier=invalid`);
    expect(invalidRes.status).toBe(400);
    expect(((await invalidRes.json()) as { error: { code: string } }).error.code).toBe('ERR_BAD_REQUEST');
  });

  it('POST /api/v1/dev/seed-session chỉ hoạt động trên local và trả 404 trên sit/production ([INFO-E2-01])', async () => {
    const localRes = await SELF.fetch(`${ORIGIN}/api/v1/dev/seed-session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ userKey: 'seed_local', plan: 'free' }),
    });
    expect(localRes.status).toBe(200);
    const localCookie = localRes.headers.get('set-cookie') ?? '';
    expect(localCookie).toContain('vs_session=');
    expect(localCookie).toContain('HttpOnly');

    const app = createApiApp();
    for (const targetEnv of ['sit', 'production'] as const) {
      const res = await app.fetch(new Request(`${ORIGIN}/api/v1/dev/seed-session`, { method: 'POST' }), {
        ...env,
        ENVIRONMENT: targetEnv,
      } as unknown as Env);
      expect(res.status).toBe(404);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe('ERR_NOT_FOUND');
    }
  });
});
