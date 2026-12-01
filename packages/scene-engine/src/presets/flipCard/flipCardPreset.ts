import {
  SCENE_PRESET_STATUS,
  SCENE_PRESET_TIER,
  type HeroKeyframe,
  type ParameterGroups,
  type ScenePreset,
} from '@vibestage/contracts';
import type { FlipCardParams, SceneParamUpdateResult } from '../../types/sceneEngineTypes.js';
import { resolvePresetParams } from '../shared/resolvePresetParams.js';

export const FLIP_CARD_PRESET_ID = 'preset_flip_card';
export const FLIP_CARD_SLUG = '3d-profile-flip-card';
export const FLIP_CARD_SCHEMA_VERSION = 1;

export const FLIP_CARD_SWATCHES = ['#FF5500', '#38BDF8', '#10B981', '#F43F5E', '#EAB308'] as const;

export const DEFAULT_FLIP_CARD_PARAMS: FlipCardParams = {
  profileName: 'MINH NGUYEN // CREATIVE DEV',
  frontRole: 'DESIGN ENGINEER · SAIGON',
  backHeadline: 'OPEN FOR SELECT Q1 COLLABS',
  backTag: 'WEBGL · RUST · @MINH.STAGE',
  accentColor: '#FF5500',
  flipProgress: 0,
  autoFlipSpeed: 0.65,
};

// 4 nhóm tham số chuẩn cho mẫu 3D Profile Flip Card hai mặt tương tác (BR-002..003, TC-045).
export const FLIP_CARD_PARAMETER_GROUPS: ParameterGroups = [
  {
    key: 'front',
    label: 'Front Identity',
    parameters: [
      {
        type: 'string',
        key: 'profileName',
        label: 'Profile Name',
        defaultValue: DEFAULT_FLIP_CARD_PARAMS.profileName,
        maxLength: 40,
      },
      {
        type: 'string',
        key: 'frontRole',
        label: 'Role Subtitle',
        defaultValue: DEFAULT_FLIP_CARD_PARAMS.frontRole,
        maxLength: 36,
      },
    ],
  },
  {
    key: 'back',
    label: 'Back Dossier',
    parameters: [
      {
        type: 'string',
        key: 'backHeadline',
        label: 'Back Headline',
        defaultValue: DEFAULT_FLIP_CARD_PARAMS.backHeadline,
        maxLength: 42,
      },
      {
        type: 'string',
        key: 'backTag',
        label: 'Stack & Handle',
        defaultValue: DEFAULT_FLIP_CARD_PARAMS.backTag,
        maxLength: 34,
      },
    ],
  },
  {
    key: 'palette',
    label: 'Metal & Accent',
    parameters: [
      {
        type: 'color',
        key: 'accentColor',
        label: 'Foil Accent',
        defaultValue: DEFAULT_FLIP_CARD_PARAMS.accentColor,
      },
    ],
  },
  {
    key: 'flip',
    label: '3D Flip Motion',
    parameters: [
      {
        type: 'number',
        key: 'flipProgress',
        label: 'Card Flip State',
        defaultValue: DEFAULT_FLIP_CARD_PARAMS.flipProgress,
        min: 0,
        max: 1,
        step: 0.05,
      },
      {
        type: 'number',
        key: 'autoFlipSpeed',
        label: 'Orbit Cadence',
        defaultValue: DEFAULT_FLIP_CARD_PARAMS.autoFlipSpeed,
        min: 0,
        max: 1.5,
        step: 0.05,
      },
    ],
  },
];

// Khung hình chuẩn HeroKeyframe cân đối cả mặt trước, mặt sau và vòng quỹ đạo trên 1:1, 4:5, 16:9 (BR-005).
export const FLIP_CARD_HERO_KEYFRAME: HeroKeyframe = {
  cameraPosition: [0, 0, 6.35],
  cameraTarget: [0, 0, 0],
  fovDeg: 36,
  presetPose: {
    elapsedSec: 1.6,
    pitchRad: -0.07,
    yawRad: 0.28,
    rollRad: -0.02,
  },
};

// Bản khai báo thực thể ScenePreset cho 3D Profile Flip Card (hạng Pro, BR-004, TC-045).
export const FLIP_CARD_PRESET: ScenePreset = {
  id: FLIP_CARD_PRESET_ID,
  slug: FLIP_CARD_SLUG,
  nameEn: '3D Profile Flip Card',
  nameVi: 'Thẻ hồ sơ lật 3D hai mặt',
  category: 'profile-card',
  tier: SCENE_PRESET_TIER.PRO,
  status: SCENE_PRESET_STATUS.ACTIVE,
  licenseVerified: true,
  licenseSource: 'MIT — VibeStage Original (Fonts: SIL OFL 1.1)',
  schemaVersion: FLIP_CARD_SCHEMA_VERSION,
  parameterGroups: FLIP_CARD_PARAMETER_GROUPS,
  heroKeyframe: FLIP_CARD_HERO_KEYFRAME,
  createdAt: '2026-12-01T00:00:00.000Z',
};

// Kiểm tra và hợp nhất bản vá tham số 3D Profile Flip Card theo lược đồ chuẩn (TC-003, TC-004).
export function resolveFlipCardParams(
  patch: Partial<FlipCardParams> | Record<string, unknown> | undefined,
  previous: FlipCardParams = DEFAULT_FLIP_CARD_PARAMS,
): SceneParamUpdateResult<FlipCardParams> {
  return resolvePresetParams(FLIP_CARD_PARAMETER_GROUPS, patch, previous);
}
