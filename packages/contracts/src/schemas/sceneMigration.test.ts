import { describe, expect, it } from 'vitest';
import { ERROR_CODE } from '../enums/errorCode.js';
import type { ParameterGroups } from './sceneParams.js';
import {
  isPlainParameterObject,
  migrateSceneParameters,
  sanitizeParameterRecord,
  validatePresetMigrationChain,
  type PresetParameterMigrationStep,
} from './sceneMigration.js';

const V2_GROUPS: ParameterGroups = [
  {
    key: 'copy',
    label: 'Copy',
    parameters: [
      { type: 'string', key: 'headline', label: 'Headline', defaultValue: 'Hello', maxLength: 56 },
    ],
  },
  {
    key: 'palette',
    label: 'Palette',
    parameters: [{ type: 'color', key: 'accentColor', label: 'Accent', defaultValue: '#FF5500' }],
  },
  {
    key: 'lighting',
    label: 'Lighting',
    parameters: [
      {
        type: 'number',
        key: 'lightIntensity',
        label: 'Light Intensity',
        defaultValue: 0.9,
        min: 0.1,
        max: 1.5,
      },
    ],
  },
];

const V3_GROUPS: ParameterGroups = [
  ...V2_GROUPS,
  {
    key: 'specular',
    label: 'Specular',
    parameters: [
      { type: 'boolean', key: 'specularHighlight', label: 'Specular Highlight', defaultValue: true },
    ],
  },
];

const STEP_1_TO_2: PresetParameterMigrationStep = {
  fromVersion: 1,
  toVersion: 2,
  migrate: ({ glow, ...rest }) => ({
    ...rest,
    lightIntensity: typeof glow === 'number' ? glow : 0.9,
  }),
};

const STEP_2_TO_3: PresetParameterMigrationStep = {
  fromVersion: 2,
  toVersion: 3,
  migrate: (params) => ({
    ...params,
    specularHighlight: params.specularHighlight ?? true,
  }),
};

describe('Scene Schema Migration & Validation (SPEC-020, BR-049, TC-070, TC-071)', () => {
  it('TC-070: nâng Scene v1 (trường glow) lên v2 (lightIntensity) và chuỗi v1 -> v2 -> v3 hợp lệ', () => {
    const v1ToV2 = migrateSceneParameters({
      presetId: 'preset_3d_tilt',
      fromVersion: 1,
      targetVersion: 2,
      targetParameterGroups: V2_GROUPS,
      parameters: { headline: 'Ship Fast', accentColor: '#FF5500', glow: 1.15 },
      steps: [STEP_1_TO_2],
    });
    expect(v1ToV2).toEqual({
      ok: true,
      toVersion: 2,
      parameters: { headline: 'Ship Fast', accentColor: '#FF5500', lightIntensity: 1.15 },
    });

    const v1ToV3 = migrateSceneParameters({
      presetId: 'preset_3d_tilt',
      fromVersion: 1,
      targetVersion: 3,
      targetParameterGroups: V3_GROUPS,
      parameters: { headline: 'Multi Hop', accentColor: '#22D3EE', glow: 1.05 },
      steps: [STEP_2_TO_3, STEP_1_TO_2],
    });
    expect(v1ToV3).toEqual({
      ok: true,
      toVersion: 3,
      parameters: {
        headline: 'Multi Hop',
        accentColor: '#22D3EE',
        lightIntensity: 1.05,
        specularHighlight: true,
      },
    });
  });

  it('TC-071: chặn thiếu mắt xích chuyển đổi theo referencedSceneVersions hoặc toàn chuỗi bằng ERR_SCHEMA_MIGRATION_MISSING', () => {
    const missing2To3 = validatePresetMigrationChain({
      presetId: 'preset_3d_tilt',
      targetVersion: 3,
      referencedSceneVersions: [2],
      steps: [STEP_1_TO_2],
    });
    expect(missing2To3).toEqual({
      ok: false,
      errorCode: ERROR_CODE.ERR_SCHEMA_MIGRATION_MISSING,
      missingFromVersion: 2,
      missingToVersion: 3,
      message: 'Missing schema migration step from v2 to v3 for preset preset_3d_tilt.',
    });

    // Khi chỉ còn Scene ở v2 thì không đòi bước 1 -> 2, nhưng nếu còn Scene ở v1 thì phải chặn.
    expect(
      validatePresetMigrationChain({
        presetId: 'preset_3d_tilt',
        targetVersion: 3,
        referencedSceneVersions: [2],
        steps: [STEP_2_TO_3],
      }),
    ).toEqual({ ok: true });

    expect(
      validatePresetMigrationChain({
        presetId: 'preset_3d_tilt',
        targetVersion: 3,
        referencedSceneVersions: [1, 2],
        steps: [STEP_2_TO_3],
      }),
    ).toMatchObject({
      ok: false,
      errorCode: ERROR_CODE.ERR_SCHEMA_MIGRATION_MISSING,
      missingFromVersion: 1,
      missingToVersion: 2,
    });

    // Không truyền referencedSceneVersions -> bắt buộc đủ mọi mắt xích 1 .. targetVersion.
    expect(
      validatePresetMigrationChain({
        presetId: 'preset_3d_tilt',
        targetVersion: 3,
        steps: [STEP_2_TO_3],
      }),
    ).toMatchObject({ ok: false, errorCode: ERROR_CODE.ERR_SCHEMA_MIGRATION_MISSING, missingFromVersion: 1 });

    // Trùng lặp fromVersion hoặc bước nhảy không liền kề đều bị chặn ngay.
    expect(
      validatePresetMigrationChain({
        presetId: 'preset_3d_tilt',
        targetVersion: 2,
        steps: [STEP_1_TO_2, STEP_1_TO_2],
      }),
    ).toMatchObject({
      ok: false,
      errorCode: ERROR_CODE.ERR_SCHEMA_MIGRATION_MISSING,
      missingFromVersion: 1,
      missingToVersion: 2,
    });
  });

  it('từ chối phiên bản nguồn sai, bước nhảy cóc, lỗi trong hàm migrate và tham số ngoài biên sau nâng cấp', () => {
    expect(
      migrateSceneParameters({
        presetId: 'preset_3d_tilt',
        fromVersion: 3,
        targetVersion: 2,
        targetParameterGroups: V2_GROUPS,
        parameters: { headline: 'A', accentColor: '#FF5500', lightIntensity: 0.9 },
        steps: [STEP_1_TO_2],
      }),
    ).toMatchObject({ ok: false, errorCode: ERROR_CODE.ERR_SCHEMA_MIGRATION_MISSING });

    expect(
      migrateSceneParameters({
        presetId: 'preset_3d_tilt',
        fromVersion: 1,
        targetVersion: 3,
        targetParameterGroups: V3_GROUPS,
        parameters: { headline: 'Skip', accentColor: '#FF5500', glow: 1.0 },
        steps: [{ fromVersion: 1, toVersion: 3, migrate: (p) => p }],
      }),
    ).toMatchObject({ ok: false, errorCode: ERROR_CODE.ERR_SCHEMA_MIGRATION_MISSING });

    expect(
      migrateSceneParameters({
        presetId: 'preset_3d_tilt',
        fromVersion: 1,
        targetVersion: 2,
        targetParameterGroups: V2_GROUPS,
        parameters: { headline: 'Boom', accentColor: '#FF5500', glow: 1.0 },
        steps: [
          { fromVersion: 1, toVersion: 2, migrate: () => new Date() as unknown as Record<string, unknown> },
        ],
      }),
    ).toMatchObject({ ok: false, errorCode: ERROR_CODE.ERR_SCHEMA_MIGRATION_MISSING });

    expect(
      migrateSceneParameters({
        presetId: 'preset_3d_tilt',
        fromVersion: 1,
        targetVersion: 2,
        targetParameterGroups: V2_GROUPS,
        parameters: { headline: 'Out Of Range', accentColor: '#FF5500', glow: 99 },
        steps: [STEP_1_TO_2],
      }),
    ).toMatchObject({ ok: false, errorCode: ERROR_CODE.ERR_INVALID_SCENE_PARAMETER });
  });

  it('[INFO-E2-03] chặn prototype ngoài chuẩn và loại bỏ __proto__ / constructor / prototype khi chuẩn hóa', () => {
    expect(isPlainParameterObject({})).toBe(true);
    expect(isPlainParameterObject(Object.create(null))).toBe(true);
    expect(isPlainParameterObject(new Date())).toBe(false);
    expect(isPlainParameterObject(['a'])).toBe(false);

    const dirty = JSON.parse(
      '{"headline":"Safe","__proto__":{"polluted":true},"constructor":"bad"}',
    ) as Record<string, unknown>;
    const clean = sanitizeParameterRecord(dirty);
    expect(Object.keys(clean)).toEqual(['headline']);
    expect(clean.polluted).toBeUndefined();
    expect(Object.hasOwn(clean, 'constructor')).toBe(false);
  });
});
