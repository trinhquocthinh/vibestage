import {
  SCENE_PRESET_STATUS,
  SCENE_PRESET_TIER,
  type HeroKeyframe,
  type ParameterGroups,
  type ScenePreset,
} from '@vibestage/contracts';
import type { SceneParamUpdateResult, TiltCardParams } from '../../types/sceneEngineTypes.js';
import { resolvePresetParams } from '../shared/resolvePresetParams.js';

export const TILT_CARD_PRESET_ID = 'preset_3d_tilt';
export const TILT_CARD_SLUG = '3d-tilt-card';
export const TILT_CARD_SCHEMA_VERSION = 1;

export const TILT_CARD_SWATCHES = ['#FF5500', '#22D3EE', '#4ADE80', '#FBBF24', '#FAFAFA'] as const;

export const DEFAULT_TILT_CARD_PARAMS: TiltCardParams = {
  headline: 'Design Engineer & Creative Builder',
  roleTag: 'AVAILABLE FOR Q4 PROJECTS',
  accentColor: '#FF5500',
  lightIntensity: 0.95,
  tiltDepth: 0.75,
};

// 4 nhóm tham số khớp nguyên bản với seed D1 (0002_seed_tilt_card_preset.sql, BR-002..003).
export const TILT_CARD_PARAMETER_GROUPS: ParameterGroups = [
  {
    key: 'copy',
    label: 'Copy',
    parameters: [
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
    ],
  },
  {
    key: 'palette',
    label: 'Palette',
    parameters: [
      {
        type: 'color',
        key: 'accentColor',
        label: 'Accent Light',
        defaultValue: DEFAULT_TILT_CARD_PARAMS.accentColor,
      },
    ],
  },
  {
    key: 'lighting',
    label: 'Lighting',
    parameters: [
      {
        type: 'number',
        key: 'lightIntensity',
        label: 'Glass Specular',
        defaultValue: DEFAULT_TILT_CARD_PARAMS.lightIntensity,
        min: 0.2,
        max: 1.4,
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
        key: 'tiltDepth',
        label: '3D Tilt Depth',
        defaultValue: DEFAULT_TILT_CARD_PARAMS.tiltDepth,
        min: 0,
        max: 1,
        step: 0.05,
      },
    ],
  },
];

// Tư thế khung hình chuẩn HeroKeyframe để chụp ScenePoster sắc nét (BR-005).
export const TILT_CARD_HERO_KEYFRAME: HeroKeyframe = {
  cameraPosition: [0, 0, 5.4],
  cameraTarget: [0, 0, 0],
  fovDeg: 36,
  presetPose: {
    elapsedSec: 1.65,
    pitchRad: -0.14,
    yawRad: 0.22,
    rollRad: -0.04,
  },
};

// Bản khai báo chuẩn thực thể ScenePreset cho 3D Glass Tilt Card (BR-004, TC-045).
export const TILT_CARD_PRESET: ScenePreset = {
  id: TILT_CARD_PRESET_ID,
  slug: TILT_CARD_SLUG,
  nameEn: '3D Glass Tilt Card',
  nameVi: 'Thẻ kính nghiêng 3D',
  category: 'profile-card',
  tier: SCENE_PRESET_TIER.FREE,
  status: SCENE_PRESET_STATUS.ACTIVE,
  licenseVerified: true,
  licenseSource: 'MIT — VibeStage Original',
  schemaVersion: TILT_CARD_SCHEMA_VERSION,
  parameterGroups: TILT_CARD_PARAMETER_GROUPS,
  heroKeyframe: TILT_CARD_HERO_KEYFRAME,
  createdAt: '2026-11-29T00:00:00.000Z',
};

// Kiểm tra và hợp nhất bản vá tham số Tilt Card theo lược đồ chuẩn (TC-003, TC-004).
export function resolveTiltCardParams(
  patch: Partial<TiltCardParams> | Record<string, unknown> | undefined,
  previous: TiltCardParams = DEFAULT_TILT_CARD_PARAMS,
): SceneParamUpdateResult<TiltCardParams> {
  return resolvePresetParams(TILT_CARD_PARAMETER_GROUPS, patch, previous);
}
