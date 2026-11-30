import { describe, expect, it } from 'vitest';
import {
  ERROR_CODE,
  HeroKeyframeSchema,
  ParameterGroupsSchema,
  ScenePresetSchema,
} from '@vibestage/contracts';
import {
  DEFAULT_TILT_CARD_PARAMS,
  TILT_CARD_HERO_KEYFRAME,
  TILT_CARD_PARAMETER_GROUPS,
  TILT_CARD_PRESET,
  TILT_CARD_PRESET_ID,
  TILT_CARD_SCHEMA_VERSION,
  TILT_CARD_SLUG,
  TILT_CARD_SWATCHES,
  resolveTiltCardParams,
} from './tiltCardPreset.js';

describe('tiltCardPreset', () => {
  it('khai báo đúng mã định danh, slug và 4 nhóm tham số khớp bản seed D1', () => {
    expect(TILT_CARD_PRESET_ID).toBe('preset_3d_tilt');
    expect(TILT_CARD_SLUG).toBe('3d-tilt-card');
    expect(TILT_CARD_SWATCHES).toHaveLength(5);

    const parsed = ParameterGroupsSchema.safeParse(TILT_CARD_PARAMETER_GROUPS);
    expect(parsed.success).toBe(true);
    expect(TILT_CARD_PARAMETER_GROUPS).toHaveLength(4);
    expect(TILT_CARD_PARAMETER_GROUPS.map((group) => group.key)).toEqual([
      'copy',
      'palette',
      'lighting',
      'motion',
    ]);

    const flatParams = TILT_CARD_PARAMETER_GROUPS.flatMap((group) => group.parameters);
    expect(flatParams).toEqual([
      {
        type: 'string',
        key: 'headline',
        label: 'Card Headline',
        defaultValue: DEFAULT_TILT_CARD_PARAMS.headline,
        maxLength: 56,
      },
      {
        type: 'string',
        key: 'roleTag',
        label: 'Status Badge',
        defaultValue: DEFAULT_TILT_CARD_PARAMS.roleTag,
        maxLength: 32,
      },
      {
        type: 'color',
        key: 'accentColor',
        label: 'Accent Light',
        defaultValue: DEFAULT_TILT_CARD_PARAMS.accentColor,
      },
      {
        type: 'number',
        key: 'lightIntensity',
        label: 'Glass Specular',
        defaultValue: DEFAULT_TILT_CARD_PARAMS.lightIntensity,
        min: 0.2,
        max: 1.4,
        step: 0.05,
      },
      {
        type: 'number',
        key: 'tiltDepth',
        label: '3D Tilt Depth',
        defaultValue: DEFAULT_TILT_CARD_PARAMS.tiltDepth,
        min: 0,
        max: 1,
        step: 0.05,
      },
    ]);
  });

  it('khai báo siêu dữ liệu ScenePreset hợp lệ với bản quyền xác thực và schemaVersion = 1 (BR-004, TC-045)', () => {
    expect(TILT_CARD_SCHEMA_VERSION).toBe(1);
    const parsed = ScenePresetSchema.safeParse(TILT_CARD_PRESET);
    expect(parsed.success).toBe(true);
    expect(TILT_CARD_PRESET.id).toBe(TILT_CARD_PRESET_ID);
    expect(TILT_CARD_PRESET.slug).toBe(TILT_CARD_SLUG);
    expect(TILT_CARD_PRESET.tier).toBe('free');
    expect(TILT_CARD_PRESET.status).toBe('active');
    expect(TILT_CARD_PRESET.licenseVerified).toBe(true);
    expect(TILT_CARD_PRESET.licenseSource).toBe('MIT — VibeStage Original');
    expect(TILT_CARD_PRESET.schemaVersion).toBe(1);
    expect(TILT_CARD_PRESET.nameEn).toBe('3D Glass Tilt Card');
    expect(TILT_CARD_PRESET.nameVi).toBe('Thẻ kính nghiêng 3D');
    expect(TILT_CARD_PRESET.category).toBe('profile-card');
    expect(TILT_CARD_PRESET.parameterGroups.length).toBeGreaterThanOrEqual(3);
    expect(TILT_CARD_PRESET.parameterGroups.length).toBeLessThanOrEqual(5);
  });

  it('khai báo HeroKeyframe hợp lệ theo lược đồ chuẩn và khớp bản seed D1 (BR-005)', () => {
    const parsed = HeroKeyframeSchema.safeParse(TILT_CARD_HERO_KEYFRAME);
    expect(parsed.success).toBe(true);
    expect(TILT_CARD_HERO_KEYFRAME).toEqual({
      cameraPosition: [0, 0, 5.4],
      cameraTarget: [0, 0, 0],
      fovDeg: 36,
      presetPose: {
        elapsedSec: 1.65,
        pitchRad: -0.14,
        yawRad: 0.22,
        rollRad: -0.04,
      },
    });
  });

  it('chấp nhận bản vá tham số hợp lệ và giữ nguyên các trường không truyền (TC-003)', () => {
    const result = resolveTiltCardParams(
      {
        headline: 'Creative Technologist',
        accentColor: '#22D3EE',
        lightIntensity: 1.2,
      },
      DEFAULT_TILT_CARD_PARAMS,
    );

    expect(result.ok).toBe(true);
    expect(result.params).toEqual({
      headline: 'Creative Technologist',
      roleTag: DEFAULT_TILT_CARD_PARAMS.roleTag,
      accentColor: '#22D3EE',
      lightIntensity: 1.2,
      tiltDepth: DEFAULT_TILT_CARD_PARAMS.tiltDepth,
    });
  });

  it('từ chối tham số sai miền màu hex, vượt khoảng số hoặc vượt độ dài chuỗi và giữ nguyên previous (TC-004)', () => {
    const previous = {
      headline: 'Saved Headline',
      roleTag: 'OPEN TO WORK',
      accentColor: '#4ADE80',
      lightIntensity: 0.85,
      tiltDepth: 0.5,
    };

    const result = resolveTiltCardParams(
      {
        headline: 'x'.repeat(57),
        roleTag: 'y'.repeat(33),
        accentColor: 'cyan',
        lightIntensity: 2.5,
        tiltDepth: -0.1,
      },
      previous,
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errorCode).toBe(ERROR_CODE.ERR_INVALID_SCENE_PARAMETER);
      expect(Object.keys(result.fieldErrors).sort()).toEqual([
        'accentColor',
        'headline',
        'lightIntensity',
        'roleTag',
        'tiltDepth',
      ]);
      expect(result.params).toEqual(previous);
      expect(result.params).not.toBe(previous);
    }
  });

  it('từ chối khóa tham số lạ không nằm trong lược đồ mẫu', () => {
    const result = resolveTiltCardParams({ unknownKey: 'boom' }, DEFAULT_TILT_CARD_PARAMS);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.fieldErrors.unknownKey).toBeDefined();
      expect(result.params).toEqual(DEFAULT_TILT_CARD_PARAMS);
    }
  });

  it('chặn payload __proto__ và bản vá không phải plain object (chống prototype pollution)', () => {
    const payloads = [
      JSON.parse('{"__proto__":{"polluted":1}}') as Record<string, unknown>,
      JSON.parse('{"__proto__":"x"}') as Record<string, unknown>,
    ];
    for (const payload of payloads) {
      const result = resolveTiltCardParams(payload, DEFAULT_TILT_CARD_PARAMS);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errorCode).toBe(ERROR_CODE.ERR_INVALID_SCENE_PARAMETER);
        expect(Object.prototype.hasOwnProperty.call(result.fieldErrors, '__proto__')).toBe(true);
        expect(result.params).toEqual(DEFAULT_TILT_CARD_PARAMS);
      }
    }
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();

    for (const invalid of [null, ['headline'], 'bad-patch']) {
      const result = resolveTiltCardParams(
        invalid as unknown as Record<string, unknown>,
        DEFAULT_TILT_CARD_PARAMS,
      );
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errorCode).toBe(ERROR_CODE.ERR_INVALID_SCENE_PARAMETER);
        expect(result.fieldErrors.patch).toBeDefined();
        expect(result.params).toEqual(DEFAULT_TILT_CARD_PARAMS);
      }
    }
  });
});
