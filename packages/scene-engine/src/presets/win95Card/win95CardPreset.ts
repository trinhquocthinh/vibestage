import {
  SCENE_PRESET_STATUS,
  SCENE_PRESET_TIER,
  type HeroKeyframe,
  type ParameterGroups,
  type ScenePreset,
} from '@vibestage/contracts';
import type { SceneParamUpdateResult, Win95CardParams } from '../../types/sceneEngineTypes.js';
import { resolvePresetParams } from '../shared/resolvePresetParams.js';

export const WIN95_CARD_PRESET_ID = 'preset_win95_card';
export const WIN95_CARD_SLUG = 'win95-nostalgia-card';
export const WIN95_CARD_SCHEMA_VERSION = 1;

export const WIN95_CARD_SWATCHES = ['#000080', '#FF5500', '#008080', '#4B0082', '#18181B'] as const;

export const DEFAULT_WIN95_CARD_PARAMS: Win95CardParams = {
  windowTitle: 'VIBESTAGE_95.EXE',
  dialogMessage: 'System ready. Ship bold creative work on the open web.',
  ctaLabel: 'OK // LAUNCH',
  titleBarColor: '#000080',
  crtScanline: 0.45,
  floatDepth: 0.7,
};

// 4 nhóm tham số chuẩn cho mẫu Win95 Nostalgia Card (BR-002..003, TC-045).
export const WIN95_CARD_PARAMETER_GROUPS: ParameterGroups = [
  {
    key: 'window',
    label: 'Window Copy',
    parameters: [
      {
        type: 'string',
        key: 'windowTitle',
        label: 'Window Title',
        defaultValue: DEFAULT_WIN95_CARD_PARAMS.windowTitle,
        maxLength: 32,
      },
      {
        type: 'string',
        key: 'dialogMessage',
        label: 'Dialog Message',
        defaultValue: DEFAULT_WIN95_CARD_PARAMS.dialogMessage,
        maxLength: 64,
      },
      {
        type: 'string',
        key: 'ctaLabel',
        label: 'CTA Label',
        defaultValue: DEFAULT_WIN95_CARD_PARAMS.ctaLabel,
        maxLength: 18,
      },
    ],
  },
  {
    key: 'palette',
    label: 'Title Bar',
    parameters: [
      {
        type: 'color',
        key: 'titleBarColor',
        label: 'Title Bar Color',
        defaultValue: DEFAULT_WIN95_CARD_PARAMS.titleBarColor,
      },
    ],
  },
  {
    key: 'crt',
    label: 'CRT Finish',
    parameters: [
      {
        type: 'number',
        key: 'crtScanline',
        label: 'CRT Scanline',
        defaultValue: DEFAULT_WIN95_CARD_PARAMS.crtScanline,
        min: 0,
        max: 1,
        step: 0.05,
      },
    ],
  },
  {
    key: 'motion',
    label: 'Window Float',
    parameters: [
      {
        type: 'number',
        key: 'floatDepth',
        label: 'Float Depth',
        defaultValue: DEFAULT_WIN95_CARD_PARAMS.floatDepth,
        min: 0,
        max: 1,
        step: 0.05,
      },
    ],
  },
];

// Khung hình chuẩn HeroKeyframe cho Win95 Nostalgia Card, cân đối cả 1:1 và 4:5 (BR-005).
export const WIN95_CARD_HERO_KEYFRAME: HeroKeyframe = {
  cameraPosition: [0, 0, 5.8],
  cameraTarget: [0, 0, 0],
  fovDeg: 36,
  presetPose: {
    elapsedSec: 1.4,
    pitchRad: -0.08,
    yawRad: 0.16,
    rollRad: -0.02,
  },
};

// Bản khai báo chuẩn thực thể ScenePreset cho Win95 Nostalgia Card (BR-004, TC-045).
export const WIN95_CARD_PRESET: ScenePreset = {
  id: WIN95_CARD_PRESET_ID,
  slug: WIN95_CARD_SLUG,
  nameEn: 'Win95 Nostalgia Card',
  nameVi: 'Thẻ hộp thoại Win95 hoài cổ',
  category: 'retro-ui',
  tier: SCENE_PRESET_TIER.FREE,
  status: SCENE_PRESET_STATUS.ACTIVE,
  licenseVerified: true,
  licenseSource: 'MIT — VibeStage Original',
  schemaVersion: WIN95_CARD_SCHEMA_VERSION,
  parameterGroups: WIN95_CARD_PARAMETER_GROUPS,
  heroKeyframe: WIN95_CARD_HERO_KEYFRAME,
  createdAt: '2026-11-29T00:00:00.000Z',
};

// Kiểm tra và hợp nhất bản vá tham số Win95 Nostalgia Card theo lược đồ chuẩn (TC-003, TC-004).
export function resolveWin95CardParams(
  patch: Partial<Win95CardParams> | Record<string, unknown> | undefined,
  previous: Win95CardParams = DEFAULT_WIN95_CARD_PARAMS,
): SceneParamUpdateResult<Win95CardParams> {
  return resolvePresetParams(WIN95_CARD_PARAMETER_GROUPS, patch, previous);
}
