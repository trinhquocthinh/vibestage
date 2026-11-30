import { describe, expect, it } from 'vitest';
import {
  ERROR_CODE,
  HeroKeyframeSchema,
  ParameterGroupsSchema,
  ScenePresetSchema,
} from '@vibestage/contracts';
import {
  DEFAULT_GLITCH_TYPE_PARAMS,
  GLITCH_TYPE_HERO_KEYFRAME,
  GLITCH_TYPE_PARAMETER_GROUPS,
  GLITCH_TYPE_PRESET,
  GLITCH_TYPE_PRESET_ID,
  GLITCH_TYPE_SCHEMA_VERSION,
  GLITCH_TYPE_SLUG,
  GLITCH_TYPE_SWATCHES,
  resolveGlitchTypeParams,
} from './glitchTypePreset.js';

describe('glitchTypePreset', () => {
  it('khai báo đúng định danh, 4 nhóm tham số (TC-045) và lược đồ ScenePreset hợp lệ (BR-004)', () => {
    expect(GLITCH_TYPE_PRESET_ID).toBe('preset_glitch_type');
    expect(GLITCH_TYPE_SLUG).toBe('glitch-kinetic-type');
    expect(GLITCH_TYPE_SCHEMA_VERSION).toBe(1);
    expect(GLITCH_TYPE_SWATCHES).toHaveLength(5);

    expect(ParameterGroupsSchema.safeParse(GLITCH_TYPE_PARAMETER_GROUPS).success).toBe(true);
    expect(GLITCH_TYPE_PARAMETER_GROUPS).toHaveLength(4);
    expect(GLITCH_TYPE_PARAMETER_GROUPS.map((g) => g.key)).toEqual([
      'typography',
      'palette',
      'glitch',
      'motion',
    ]);

    const presetCheck = ScenePresetSchema.safeParse(GLITCH_TYPE_PRESET);
    expect(presetCheck.success).toBe(true);
    expect(GLITCH_TYPE_PRESET.licenseVerified).toBe(true);
    expect(GLITCH_TYPE_PRESET.licenseSource).toBe('MIT — VibeStage Original');
    expect(GLITCH_TYPE_PRESET.schemaVersion).toBe(1);
    expect(GLITCH_TYPE_PRESET.tier).toBe('free');
    expect(GLITCH_TYPE_PRESET.status).toBe('active');
  });

  it('khai báo HeroKeyframe hợp lệ theo lược đồ chuẩn (BR-005)', () => {
    expect(HeroKeyframeSchema.safeParse(GLITCH_TYPE_HERO_KEYFRAME).success).toBe(true);
    expect(GLITCH_TYPE_HERO_KEYFRAME).toEqual({
      cameraPosition: [0, 0, 5.35],
      cameraTarget: [0, 0, 0],
      fovDeg: 36,
      presetPose: {
        elapsedSec: 1.35,
        pitchRad: 0.04,
        yawRad: -0.07,
        rollRad: 0,
      },
    });
  });

  it('chấp nhận bản vá tham số hợp lệ và bỏ qua giá trị undefined (TC-003)', () => {
    const result = resolveGlitchTypeParams(
      {
        statement: 'BUILD FAST SHIP CLEAN',
        accentColor: '#22D3EE',
        glitchIntensity: 0.8,
        waveSpeed: undefined,
      },
      DEFAULT_GLITCH_TYPE_PARAMS,
    );

    expect(result.ok).toBe(true);
    expect(result.params).toEqual({
      statement: 'BUILD FAST SHIP CLEAN',
      monoTag: DEFAULT_GLITCH_TYPE_PARAMS.monoTag,
      accentColor: '#22D3EE',
      glitchIntensity: 0.8,
      waveSpeed: DEFAULT_GLITCH_TYPE_PARAMS.waveSpeed,
    });
  });

  it('từ chối tham số sai miền màu, độ dài chuỗi, khoảng số hoặc khóa lạ và giữ nguyên previous (TC-004)', () => {
    const previous = {
      statement: 'PRECISION STUDIO',
      monoTag: 'WEBGL // 60FPS',
      accentColor: '#4ADE80',
      glitchIntensity: 0.4,
      waveSpeed: 1.2,
    };

    const bad = resolveGlitchTypeParams(
      {
        statement: 'A'.repeat(43),
        monoTag: 'B'.repeat(33),
        accentColor: 'orange',
        glitchIntensity: 1.5,
        waveSpeed: 0.1,
      },
      previous,
    );
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.errorCode).toBe(ERROR_CODE.ERR_INVALID_SCENE_PARAMETER);
      expect(Object.keys(bad.fieldErrors).sort()).toEqual([
        'accentColor',
        'glitchIntensity',
        'monoTag',
        'statement',
        'waveSpeed',
      ]);
      expect(bad.params).toEqual(previous);
      expect(bad.params).not.toBe(previous);
    }

    const unknown = resolveGlitchTypeParams({ invalidKey: 123 }, previous);
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) {
      expect(unknown.fieldErrors.invalidKey).toBeDefined();
      expect(unknown.params).toEqual(previous);
    }
  });
});
