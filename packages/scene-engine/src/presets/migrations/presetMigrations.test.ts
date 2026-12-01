import { ERROR_CODE, migrateSceneParameters, validatePresetMigrationChain } from '@vibestage/contracts';
import { describe, expect, it } from 'vitest';
import { EPIC2_SCENE_PRESETS } from '../mountPresetScene.js';
import { resolvePresetParams } from '../shared/resolvePresetParams.js';
import { DEFAULT_TILT_CARD_PARAMS, TILT_CARD_PARAMETER_GROUPS } from '../tiltCard/tiltCardPreset.js';
import { ACTIVE_PRESET_VERSION_FIXTURES, EVOLUTION_SIMULATION_FIXTURES } from './legacySceneFixtures.js';
import {
  assertPublishablePresetMigrations,
  SCENE_ENGINE_PRESET_MIGRATIONS,
  upgradePresetSceneParameters,
} from './presetMigrations.js';

describe('SceneEngine Preset Schema Migrations & Legacy Fixtures (NFR-9, TC-070, TC-071, TC-076)', () => {
  it('TC-076: 100% ScenePreset đang hoạt động có manifest hợp lệ và toàn bộ fixture mọi phiên bản đều nâng cấp qua kiểm tra', () => {
    assertPublishablePresetMigrations(EPIC2_SCENE_PRESETS);

    for (const preset of EPIC2_SCENE_PRESETS) {
      const manifest = SCENE_ENGINE_PRESET_MIGRATIONS[preset.id];
      expect(manifest).toBeDefined();
      expect(manifest?.presetSlug).toBe(preset.slug);
      expect(manifest?.currentVersion).toBe(preset.schemaVersion);

      const chainCheck = validatePresetMigrationChain({
        presetId: preset.id,
        targetVersion: preset.schemaVersion,
        steps: manifest?.steps ?? [],
      });
      expect(chainCheck).toEqual({ ok: true });

      const presetFixtures = ACTIVE_PRESET_VERSION_FIXTURES.filter((item) => item.presetId === preset.id);
      for (let version = 1; version <= preset.schemaVersion; version += 1) {
        const versionFixture = presetFixtures.find((item) => item.schemaVersion === version);
        expect(versionFixture).toBeDefined();
        const upgraded = upgradePresetSceneParameters({
          preset,
          fromVersion: versionFixture!.schemaVersion,
          parameters: versionFixture!.parameters,
        });
        expect(upgraded.ok).toBe(true);
        if (upgraded.ok) {
          expect(upgraded.toVersion).toBe(preset.schemaVersion);
        }
      }
    }
  });

  it('TC-070 & TC-076: nâng cấp trọn vẹn bộ fixture mô phỏng tiến hóa v1 -> v2 -> v3 cho 3D Tilt Card', () => {
    const chainCheck = validatePresetMigrationChain({
      presetId: EVOLUTION_SIMULATION_FIXTURES.presetId,
      targetVersion: EVOLUTION_SIMULATION_FIXTURES.targetVersion,
      referencedSceneVersions: [1, 2],
      steps: EVOLUTION_SIMULATION_FIXTURES.steps,
    });
    expect(chainCheck).toEqual({ ok: true });

    for (const fixture of EVOLUTION_SIMULATION_FIXTURES.fixtures) {
      const result = migrateSceneParameters({
        presetId: fixture.presetId,
        fromVersion: fixture.schemaVersion,
        targetVersion: EVOLUTION_SIMULATION_FIXTURES.targetVersion,
        targetParameterGroups: EVOLUTION_SIMULATION_FIXTURES.targetParameterGroups,
        parameters: fixture.parameters,
        steps: EVOLUTION_SIMULATION_FIXTURES.steps,
      });
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.toVersion).toBe(3);
        expect(result.parameters).toEqual(fixture.expectedUpgradedParameters);
      }
    }
  });

  it('TC-071: assertPublishablePresetMigrations từ chối ERR_SCHEMA_MIGRATION_MISSING nếu mẫu thiếu bước chuyển đổi', () => {
    const first = EPIC2_SCENE_PRESETS[0]!;
    expect(() =>
      assertPublishablePresetMigrations([{ ...first, schemaVersion: first.schemaVersion + 1 }]),
    ).toThrowError(ERROR_CODE.ERR_SCHEMA_MIGRATION_MISSING);
  });

  it('[INFO-E2-03] resolvePresetParams từ chối patch có prototype lạ như Date/class instance', () => {
    const fakeObject = new Date() as unknown as Record<string, unknown>;
    const rejected = resolvePresetParams(TILT_CARD_PARAMETER_GROUPS, fakeObject, DEFAULT_TILT_CARD_PARAMS);
    expect(rejected.ok).toBe(false);
    if (!rejected.ok) {
      expect(rejected.errorCode).toBe(ERROR_CODE.ERR_INVALID_SCENE_PARAMETER);
      expect(rejected.params).toEqual(DEFAULT_TILT_CARD_PARAMS);
    }
  });
});
