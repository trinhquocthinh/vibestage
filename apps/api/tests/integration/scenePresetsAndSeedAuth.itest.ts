/// <reference types="@cloudflare/vitest-plugin/types" />
import { applyD1Migrations, env, SELF } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApiApp } from '../../src/app.js';

interface TestEnvWithMigrations extends Env {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
}

const ORIGIN = 'https://vibestage-sit.toniboy.io.vn';

describe('Scene Presets Catalog & Dev Seed Session Integration (E1-S1-T2)', () => {
  beforeAll(async () => {
    const testEnv = env as TestEnvWithMigrations;
    await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS);
    const base = await env.DB.prepare(
      'SELECT parameter_schema_json, hero_keyframe_json FROM scene_presets WHERE id = ?',
    )
      .bind('preset_3d_tilt')
      .first<{ parameter_schema_json: string; hero_keyframe_json: string }>();

    // Seed 8 active (5 free gồm preset_3d_tilt, 3 pro), 2 deprecated, 1 active license_verified = 0.
    const rows = [
      ['preset_free_2', 'free', 'active', 1],
      ['preset_free_3', 'free', 'active', 1],
      ['preset_free_4', 'free', 'active', 1],
      ['preset_free_5', 'free', 'active', 1],
      ['preset_pro_1', 'pro', 'active', 1],
      ['preset_pro_2', 'pro', 'active', 1],
      ['preset_pro_3', 'pro', 'active', 1],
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

  it('TC-001 & TC-002: GET /api/v1/scene-presets trả 8 mẫu active đã xác thực, lọc tier và chặn query sai', async () => {
    const allRes = await SELF.fetch(`${ORIGIN}/api/v1/scene-presets`);
    const allBody = (await allRes.json()) as { items: Array<{ id: string }> };
    expect(allRes.status).toBe(200);
    expect(allBody.items).toHaveLength(8);
    expect(allBody.items.some((i) => i.id === 'preset_dep_1' || i.id === 'preset_unverified')).toBe(false);

    const freeRes = await SELF.fetch(`${ORIGIN}/api/v1/scene-presets?tier=free`);
    const freeBody = (await freeRes.json()) as { items: Array<{ tier: string }> };
    expect(freeRes.status).toBe(200);
    expect(freeBody.items).toHaveLength(5);
    expect(freeBody.items.every((i) => i.tier === 'free')).toBe(true);

    const invalidRes = await SELF.fetch(`${ORIGIN}/api/v1/scene-presets?tier=invalid`);
    expect(invalidRes.status).toBe(400);
    expect(((await invalidRes.json()) as { error: { code: string } }).error.code).toBe('ERR_BAD_REQUEST');
  });

  it('POST /api/v1/dev/seed-session cấp cookie vs_session trên local/sit và trả 404 trên production', async () => {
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
    const sitRes = await app.fetch(new Request(`${ORIGIN}/api/v1/dev/seed-session`, { method: 'POST' }), {
      ...env,
      ENVIRONMENT: 'sit',
    } as unknown as Env);
    expect(sitRes.status).toBe(200);
    expect(sitRes.headers.get('set-cookie')).toContain('Secure');

    const prodRes = await app.fetch(new Request(`${ORIGIN}/api/v1/dev/seed-session`, { method: 'POST' }), {
      ...env,
      ENVIRONMENT: 'production',
    } as unknown as Env);
    expect(prodRes.status).toBe(404);
  });
});
