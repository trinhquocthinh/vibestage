import {
  SCENE_PRESET_STATUS,
  SCENE_PRESET_TIER,
  type HeroKeyframe,
  type ParameterGroups,
  type ScenePreset,
} from '@vibestage/contracts';
import type { PolaroidFilmParams, SceneParamUpdateResult } from '../../types/sceneEngineTypes.js';
import { resolvePresetParams } from '../shared/resolvePresetParams.js';

export const POLAROID_FILM_PRESET_ID = 'preset_polaroid_film';
export const POLAROID_FILM_SLUG = 'polaroid-retro-film';
export const POLAROID_FILM_SCHEMA_VERSION = 1;

export const POLAROID_FILM_SWATCHES = ['#FF5500', '#FBBF24', '#22D3EE', '#4ADE80', '#FAFAFA'] as const;

export const DEFAULT_POLAROID_FILM_PARAMS: PolaroidFilmParams = {
  caption: 'Late night studio build · Tokyo',
  dateStamp: 'NOV 29 · 2026',
  filmTint: '#FF5500',
  grainAndWarmth: 0.65,
  floatTilt: 0.7,
};

// 3 nhóm tham số chuẩn cho mẫu Polaroid Retro Film (BR-002..003, TC-045).
export const POLAROID_FILM_PARAMETER_GROUPS: ParameterGroups = [
  {
    key: 'story',
    label: 'Story',
    parameters: [
      {
        type: 'string',
        key: 'caption',
        label: 'Frame Caption',
        defaultValue: DEFAULT_POLAROID_FILM_PARAMS.caption,
        maxLength: 44,
      },
      {
        type: 'string',
        key: 'dateStamp',
        label: 'Date Stamp',
        defaultValue: DEFAULT_POLAROID_FILM_PARAMS.dateStamp,
        maxLength: 20,
      },
    ],
  },
  {
    key: 'film',
    label: 'Film',
    parameters: [
      {
        type: 'color',
        key: 'filmTint',
        label: 'Emulsion Tone',
        defaultValue: DEFAULT_POLAROID_FILM_PARAMS.filmTint,
      },
      {
        type: 'number',
        key: 'grainAndWarmth',
        label: 'Grain & Warmth',
        defaultValue: DEFAULT_POLAROID_FILM_PARAMS.grainAndWarmth,
        min: 0,
        max: 1,
        step: 0.05,
      },
    ],
  },
  {
    key: 'motion',
    label: 'Motion',
    parameters: [
      {
        type: 'number',
        key: 'floatTilt',
        label: 'Paper Float Tilt',
        defaultValue: DEFAULT_POLAROID_FILM_PARAMS.floatTilt,
        min: 0,
        max: 1,
        step: 0.05,
      },
    ],
  },
];

// Khung hình chuẩn HeroKeyframe để xuất tĩnh sắc nét cho Polaroid Retro Film (BR-005).
export const POLAROID_FILM_HERO_KEYFRAME: HeroKeyframe = {
  cameraPosition: [0, 0, 5.4],
  cameraTarget: [0, 0, 0],
  fovDeg: 36,
  presetPose: {
    elapsedSec: 1.2,
    pitchRad: -0.07,
    yawRad: 0.17,
    rollRad: -0.078,
  },
};

// Bản khai báo chuẩn thực thể ScenePreset cho Polaroid Retro Film (BR-004, TC-045).
export const POLAROID_FILM_PRESET: ScenePreset = {
  id: POLAROID_FILM_PRESET_ID,
  slug: POLAROID_FILM_SLUG,
  nameEn: 'Polaroid Retro Film',
  nameVi: 'Khung ảnh phim Polaroid',
  category: 'retro-photo',
  tier: SCENE_PRESET_TIER.FREE,
  status: SCENE_PRESET_STATUS.ACTIVE,
  licenseVerified: true,
  licenseSource: 'MIT — VibeStage Original',
  schemaVersion: POLAROID_FILM_SCHEMA_VERSION,
  parameterGroups: POLAROID_FILM_PARAMETER_GROUPS,
  heroKeyframe: POLAROID_FILM_HERO_KEYFRAME,
  createdAt: '2026-11-29T00:00:00.000Z',
};

// Kiểm tra và hợp nhất bản vá tham số Polaroid Retro Film theo lược đồ chuẩn (TC-003, TC-004).
export function resolvePolaroidFilmParams(
  patch: Partial<PolaroidFilmParams> | Record<string, unknown> | undefined,
  previous: PolaroidFilmParams = DEFAULT_POLAROID_FILM_PARAMS,
): SceneParamUpdateResult<PolaroidFilmParams> {
  return resolvePresetParams(POLAROID_FILM_PARAMETER_GROUPS, patch, previous);
}
