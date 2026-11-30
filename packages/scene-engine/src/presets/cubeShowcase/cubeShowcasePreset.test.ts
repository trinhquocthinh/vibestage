import {
  ERROR_CODE,
  HeroKeyframeSchema,
  ParameterGroupsSchema,
  ScenePresetSchema,
} from '@vibestage/contracts';
import { describe, expect, it } from 'vitest';
import {
  CUBE_SHOWCASE_HERO_KEYFRAME,
  CUBE_SHOWCASE_PARAMETER_GROUPS,
  CUBE_SHOWCASE_PRESET,
  CUBE_SHOWCASE_PRESET_ID,
  CUBE_SHOWCASE_SCHEMA_VERSION,
  CUBE_SHOWCASE_SLUG,
  CUBE_SHOWCASE_SWATCHES,
  DEFAULT_CUBE_SHOWCASE_PARAMS,
  resolveCubeShowcaseParams,
} from './cubeShowcasePreset.js';

describe('cubeShowcasePreset', () => {
  it('khai báo đúng định danh, tier pro, 4 nhóm tham số (TC-045) và lược đồ ScenePreset hợp lệ (BR-004)', () => {
    expect(CUBE_SHOWCASE_PRESET_ID).toBe('preset_cube_showcase');
    expect(CUBE_SHOWCASE_SLUG).toBe('3d-cube-showcase');
    expect(CUBE_SHOWCASE_SCHEMA_VERSION).toBe(1);
    expect(CUBE_SHOWCASE_SWATCHES).toHaveLength(5);

    expect(ParameterGroupsSchema.safeParse(CUBE_SHOWCASE_PARAMETER_GROUPS).success).toBe(true);
    expect(CUBE_SHOWCASE_PARAMETER_GROUPS).toHaveLength(4);
    expect(CUBE_SHOWCASE_PARAMETER_GROUPS.map((g) => g.key)).toEqual([
      'faces',
      'palette',
      'lighting',
      'motion',
    ]);

    const presetCheck = ScenePresetSchema.safeParse(CUBE_SHOWCASE_PRESET);
    expect(presetCheck.success).toBe(true);
    expect(CUBE_SHOWCASE_PRESET.tier).toBe('pro');
    expect(CUBE_SHOWCASE_PRESET.status).toBe('active');
    expect(CUBE_SHOWCASE_PRESET.category).toBe('3d-showcase');
    expect(CUBE_SHOWCASE_PRESET.schemaVersion).toBe(1);
    expect(CUBE_SHOWCASE_PRESET.licenseVerified).toBe(true);
    expect(CUBE_SHOWCASE_PRESET.licenseSource).toBe('MIT — VibeStage Original');
  });

  it('khai báo HeroKeyframe 3/4 hợp lệ theo lược đồ chuẩn (BR-005)', () => {
    expect(HeroKeyframeSchema.safeParse(CUBE_SHOWCASE_HERO_KEYFRAME).success).toBe(true);
    expect(CUBE_SHOWCASE_HERO_KEYFRAME).toEqual({
      cameraPosition: [0, 0.15, 6.5],
      cameraTarget: [0, 0, 0],
      fovDeg: 36,
      presetPose: {
        elapsedSec: 1.5,
        pitchRad: 0.38,
        yawRad: -0.58,
        rollRad: 0.03,
      },
    });
  });

  it('chấp nhận bản vá tham số hợp lệ và bỏ qua trường undefined (TC-003)', () => {
    const result = resolveCubeShowcaseParams(
      {
        primaryTitle: 'RELEASE V3.0 // EDGE CORE',
        accentColor: '#22D3EE',
        rimGlow: 1.15,
        spinSpeed: undefined,
      },
      DEFAULT_CUBE_SHOWCASE_PARAMS,
    );

    expect(result.ok).toBe(true);
    expect(result.params).toEqual({
      primaryTitle: 'RELEASE V3.0 // EDGE CORE',
      secondaryMetric: DEFAULT_CUBE_SHOWCASE_PARAMS.secondaryMetric,
      topBadge: DEFAULT_CUBE_SHOWCASE_PARAMS.topBadge,
      accentColor: '#22D3EE',
      rimGlow: 1.15,
      spinSpeed: DEFAULT_CUBE_SHOWCASE_PARAMS.spinSpeed,
    });
  });

  it('từ chối tham số sai miền màu, vượt độ dài, ngoài khoảng số hoặc khóa lạ và giữ nguyên previous (TC-004)', () => {
    const previous = {
      primaryTitle: 'STABLE BUILD',
      secondaryMetric: '12MS P99 GLOBAL',
      topBadge: 'NODE 09 · ACTIVE',
      accentColor: '#4ADE80',
      rimGlow: 0.6,
      spinSpeed: 0.5,
    };

    const bad = resolveCubeShowcaseParams(
      {
        primaryTitle: 'A'.repeat(41),
        secondaryMetric: 'B'.repeat(33),
        topBadge: 'C'.repeat(29),
        accentColor: 'orange',
        rimGlow: 2.0,
        spinSpeed: -0.1,
      },
      previous,
    );
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.errorCode).toBe(ERROR_CODE.ERR_INVALID_SCENE_PARAMETER);
      expect(Object.keys(bad.fieldErrors).sort()).toEqual([
        'accentColor',
        'primaryTitle',
        'rimGlow',
        'secondaryMetric',
        'spinSpeed',
        'topBadge',
      ]);
      expect(bad.params).toEqual(previous);
      expect(bad.params).not.toBe(previous);
    }

    const unknown = resolveCubeShowcaseParams({ mysteryKey: 1 }, previous);
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) {
      expect(unknown.fieldErrors.mysteryKey).toBeDefined();
      expect(unknown.params).toEqual(previous);
    }
  });

  it('chặn payload __proto__ và bản vá không phải plain object (chống prototype pollution)', () => {
    const payloads = [
      JSON.parse('{"__proto__":{"polluted":1}}') as Record<string, unknown>,
      JSON.parse('{"__proto__":"bad"}') as Record<string, unknown>,
    ];
    for (const payload of payloads) {
      const res = resolveCubeShowcaseParams(payload, DEFAULT_CUBE_SHOWCASE_PARAMS);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.errorCode).toBe(ERROR_CODE.ERR_INVALID_SCENE_PARAMETER);
        expect(Object.prototype.hasOwnProperty.call(res.fieldErrors, '__proto__')).toBe(true);
        expect(res.params).toEqual(DEFAULT_CUBE_SHOWCASE_PARAMS);
      }
    }
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();

    for (const invalid of [null, ['primaryTitle'], 'raw']) {
      const res = resolveCubeShowcaseParams(
        invalid as unknown as Record<string, unknown>,
        DEFAULT_CUBE_SHOWCASE_PARAMS,
      );
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.fieldErrors.patch).toBeDefined();
        expect(res.params).toEqual(DEFAULT_CUBE_SHOWCASE_PARAMS);
      }
    }
  });
});
