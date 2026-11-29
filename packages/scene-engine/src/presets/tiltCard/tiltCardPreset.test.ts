import { describe, expect, it } from 'vitest';
import { ERROR_CODE, HeroKeyframeSchema, ParameterGroupsSchema } from '@vibestage/contracts';
import {
  DEFAULT_TILT_CARD_PARAMS,
  TILT_CARD_HERO_KEYFRAME,
  TILT_CARD_PARAMETER_GROUPS,
  TILT_CARD_PRESET_ID,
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
});
