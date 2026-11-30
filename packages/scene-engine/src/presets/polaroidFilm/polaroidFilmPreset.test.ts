import { describe, expect, it } from 'vitest';
import {
  ERROR_CODE,
  HeroKeyframeSchema,
  ParameterGroupsSchema,
  ScenePresetSchema,
} from '@vibestage/contracts';
import {
  DEFAULT_POLAROID_FILM_PARAMS,
  POLAROID_FILM_HERO_KEYFRAME,
  POLAROID_FILM_PARAMETER_GROUPS,
  POLAROID_FILM_PRESET,
  POLAROID_FILM_PRESET_ID,
  POLAROID_FILM_SCHEMA_VERSION,
  POLAROID_FILM_SLUG,
  POLAROID_FILM_SWATCHES,
  resolvePolaroidFilmParams,
} from './polaroidFilmPreset.js';

describe('polaroidFilmPreset', () => {
  it('khai báo đúng định danh, 3 nhóm tham số (TC-045) và lược đồ ScenePreset hợp lệ (BR-004)', () => {
    expect(POLAROID_FILM_PRESET_ID).toBe('preset_polaroid_film');
    expect(POLAROID_FILM_SLUG).toBe('polaroid-retro-film');
    expect(POLAROID_FILM_SCHEMA_VERSION).toBe(1);
    expect(POLAROID_FILM_SWATCHES).toHaveLength(5);

    expect(ParameterGroupsSchema.safeParse(POLAROID_FILM_PARAMETER_GROUPS).success).toBe(true);
    expect(POLAROID_FILM_PARAMETER_GROUPS).toHaveLength(3);
    expect(POLAROID_FILM_PARAMETER_GROUPS.map((g) => g.key)).toEqual(['story', 'film', 'motion']);

    const presetCheck = ScenePresetSchema.safeParse(POLAROID_FILM_PRESET);
    expect(presetCheck.success).toBe(true);
    expect(POLAROID_FILM_PRESET.licenseVerified).toBe(true);
    expect(POLAROID_FILM_PRESET.licenseSource).toBe('MIT — VibeStage Original');
    expect(POLAROID_FILM_PRESET.schemaVersion).toBe(1);
    expect(POLAROID_FILM_PRESET.tier).toBe('free');
    expect(POLAROID_FILM_PRESET.status).toBe('active');
  });

  it('khai báo HeroKeyframe hợp lệ theo lược đồ chuẩn (BR-005)', () => {
    expect(HeroKeyframeSchema.safeParse(POLAROID_FILM_HERO_KEYFRAME).success).toBe(true);
    expect(POLAROID_FILM_HERO_KEYFRAME).toEqual({
      cameraPosition: [0, 0, 5.4],
      cameraTarget: [0, 0, 0],
      fovDeg: 36,
      presetPose: {
        elapsedSec: 1.2,
        pitchRad: -0.07,
        yawRad: 0.17,
        rollRad: -0.078,
      },
    });
  });

  it('chấp nhận bản vá tham số hợp lệ và bỏ qua trường undefined (TC-003)', () => {
    const result = resolvePolaroidFilmParams(
      {
        caption: 'Midnight Shibuya Crossing',
        filmTint: '#FBBF24',
        grainAndWarmth: 0.85,
        floatTilt: undefined,
      },
      DEFAULT_POLAROID_FILM_PARAMS,
    );

    expect(result.ok).toBe(true);
    expect(result.params).toEqual({
      caption: 'Midnight Shibuya Crossing',
      dateStamp: DEFAULT_POLAROID_FILM_PARAMS.dateStamp,
      filmTint: '#FBBF24',
      grainAndWarmth: 0.85,
      floatTilt: DEFAULT_POLAROID_FILM_PARAMS.floatTilt,
    });
  });

  it('từ chối tham số sai miền màu, độ dài chuỗi, khoảng số hoặc khóa lạ và giữ nguyên previous (TC-004)', () => {
    const previous = {
      caption: 'Saved Polaroid',
      dateStamp: 'DEC 01 · 2026',
      filmTint: '#22D3EE',
      grainAndWarmth: 0.5,
      floatTilt: 0.6,
    };

    const bad = resolvePolaroidFilmParams(
      {
        caption: 'C'.repeat(45),
        dateStamp: 'D'.repeat(21),
        filmTint: 'sepia',
        grainAndWarmth: -0.2,
        floatTilt: 1.4,
      },
      previous,
    );
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.errorCode).toBe(ERROR_CODE.ERR_INVALID_SCENE_PARAMETER);
      expect(Object.keys(bad.fieldErrors).sort()).toEqual([
        'caption',
        'dateStamp',
        'filmTint',
        'floatTilt',
        'grainAndWarmth',
      ]);
      expect(bad.params).toEqual(previous);
      expect(bad.params).not.toBe(previous);
    }

    const unknown = resolvePolaroidFilmParams({ extraField: 'nope' }, previous);
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) {
      expect(unknown.fieldErrors.extraField).toBeDefined();
      expect(unknown.params).toEqual(previous);
    }
  });
});
