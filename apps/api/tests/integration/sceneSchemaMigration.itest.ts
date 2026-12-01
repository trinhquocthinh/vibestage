/// <reference types="@cloudflare/vitest-plugin/types" />
import { applyD1Migrations, env, SELF } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { saveAndPublishScene } from '../../src/features/scenes/application/saveAndPublishScene.js';
import { createDrizzleScenePresetRepository } from '../../src/features/scenes/infrastructure/drizzleScenePresetRepository.js';
import { createDrizzleSceneRepository } from '../../src/features/scenes/infrastructure/drizzleSceneRepository.js';
import { createR2MediaStorage } from '../../src/features/scenes/infrastructure/r2MediaStorage.js';

interface TestEnvWithMigrations extends Env {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
}

const ORIGIN = 'http://localhost:5173';

describe('Scene Schema Version & Parameter Migration Integration (E3-S2-T1, SPEC-020)', () => {
  beforeAll(async () => {
    const testEnv = env as TestEnvWithMigrations;
    await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS);
  });

  it('ẩn mẫu v2 thiếu mắt xích khỏi GET /scene-presets, chặn PATCH 500 ERR_SCHEMA_MIGRATION_MISSING và nâng cấp D1 khi đủ hàm chuyển đổi', async () => {
    const seedRes = await SELF.fetch(`${ORIGIN}/api/v1/dev/seed-session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ userKey: 'e3s2t1_mig_user', plan: 'free' }),
    });
    expect(seedRes.status).toBe(200);
    const seedBody = (await seedRes.json()) as { user: { id: string } };
    const cookie = (seedRes.headers.get('set-cookie') ?? '').split(';')[0] ?? '';

    const basePreset = await env.DB.prepare(
      'SELECT parameter_schema_json, hero_keyframe_json FROM scene_presets WHERE id = ?',
    )
      .bind('preset_3d_tilt')
      .first<{ parameter_schema_json: string; hero_keyframe_json: string }>();

    await env.DB.prepare(
      `INSERT OR REPLACE INTO scene_presets (id, slug, name_en, name_vi, category, tier, status,
        license_verified, license_source, schema_version, parameter_schema_json, hero_keyframe_json, created_at)
       VALUES ('preset_unmig_v2', 'unmig-v2', 'Unmigrated V2', 'Unmigrated V2', 'profile-card', 'free', 'active',
        1, 'MIT', 2, ?, ?, '2026-12-01T00:00:00.000Z')`,
    )
      .bind(basePreset?.parameter_schema_json, basePreset?.hero_keyframe_json)
      .run();

    const listRes = await SELF.fetch(`${ORIGIN}/api/v1/scene-presets`);
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { items: Array<{ id: string }> };
    expect(listBody.items.some((item) => item.id === 'preset_unmig_v2')).toBe(false);

    await env.DB.prepare(
      `INSERT OR REPLACE INTO scenes (id, owner_id, preset_id, schema_version, title, parameters_json, status, created_at, updated_at)
       VALUES ('scn_mig_v1', ?, 'preset_unmig_v2', 1, 'Legacy V1', ?, 'draft', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z')`,
    )
      .bind(
        seedBody.user.id,
        JSON.stringify({
          headline: 'V1 Glow',
          roleTag: 'BUILDER',
          accentColor: '#FF5500',
          glow: 1.25,
          tiltDepth: 0.7,
        }),
      )
      .run();

    const missingRes = await SELF.fetch(`${ORIGIN}/api/v1/scenes/scn_mig_v1`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie, origin: ORIGIN },
      body: JSON.stringify({ title: 'Should Fail Migration' }),
    });
    expect(missingRes.status).toBe(500);
    expect(((await missingRes.json()) as { error: { code: string } }).error.code).toBe(
      'ERR_SCHEMA_MIGRATION_MISSING',
    );

    const upgradedDto = await saveAndPublishScene(
      {
        actor: { userId: seedBody.user.id, subscriptionPlan: 'free' },
        sceneId: 'scn_mig_v1',
        title: 'Upgraded V2',
      },
      {
        presetRepository: createDrizzleScenePresetRepository(env.DB),
        sceneRepository: createDrizzleSceneRepository(env.DB),
        mediaStorage: createR2MediaStorage(env.MEDIA_BUCKET),
        presetMigrations: {
          preset_unmig_v2: [
            {
              fromVersion: 1,
              toVersion: 2,
              migrate: ({ glow, ...rest }) => ({
                ...rest,
                lightIntensity: typeof glow === 'number' ? glow : 0.9,
              }),
            },
          ],
        },
      },
    );
    expect(upgradedDto.schemaVersion).toBe(2);
    expect(upgradedDto.parameters).toMatchObject({ headline: 'V1 Glow', lightIntensity: 1.25 });

    const rowAfter = await env.DB.prepare('SELECT schema_version, parameters_json FROM scenes WHERE id = ?')
      .bind('scn_mig_v1')
      .first<{ schema_version: number; parameters_json: string }>();
    expect(rowAfter?.schema_version).toBe(2);
    expect(JSON.parse(rowAfter?.parameters_json ?? '{}')).toMatchObject({ lightIntensity: 1.25 });
  });
});
