import {
  SCENE_PRESET_STATUS,
  SCENE_PRESET_TIER,
  type HeroKeyframe,
  type ParameterGroups,
  type ScenePreset,
} from '@vibestage/contracts';
import type { CubeShowcaseParams, SceneParamUpdateResult } from '../../types/sceneEngineTypes.js';
import { resolvePresetParams } from '../shared/resolvePresetParams.js';

export const CUBE_SHOWCASE_PRESET_ID = 'preset_cube_showcase';
export const CUBE_SHOWCASE_SLUG = '3d-cube-showcase';
export const CUBE_SHOWCASE_SCHEMA_VERSION = 1;

export const CUBE_SHOWCASE_SWATCHES = ['#FF5500', '#22D3EE', '#4ADE80', '#FBBF24', '#FAFAFA'] as const;

export const DEFAULT_CUBE_SHOWCASE_PARAMS: CubeShowcaseParams = {
  primaryTitle: 'LAUNCH V2.4 // ZERO LATENCY',
  secondaryMetric: '99.98% EDGE UPTIME',
  topBadge: 'BUILD 04 · PRODUCTION',
  accentColor: '#FF5500',
  rimGlow: 0.8,
  spinSpeed: 0.75,
};

// 4 nhóm tham số chuẩn cho mẫu Interactive 3D Cube Showcase (BR-002..003, TC-045).
export const CUBE_SHOWCASE_PARAMETER_GROUPS: ParameterGroups = [
  {
    key: 'faces',
    label: 'Cube Faces',
    parameters: [
      {
        type: 'string',
        key: 'primaryTitle',
        label: 'Front Title',
        defaultValue: DEFAULT_CUBE_SHOWCASE_PARAMS.primaryTitle,
        maxLength: 40,
      },
      {
        type: 'string',
        key: 'secondaryMetric',
        label: 'Side Metric',
        defaultValue: DEFAULT_CUBE_SHOWCASE_PARAMS.secondaryMetric,
        maxLength: 32,
      },
      {
        type: 'string',
        key: 'topBadge',
        label: 'Top Badge',
        defaultValue: DEFAULT_CUBE_SHOWCASE_PARAMS.topBadge,
        maxLength: 28,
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
        label: 'Rim Accent',
        defaultValue: DEFAULT_CUBE_SHOWCASE_PARAMS.accentColor,
      },
    ],
  },
  {
    key: 'lighting',
    label: 'Surface & Rim',
    parameters: [
      {
        type: 'number',
        key: 'rimGlow',
        label: 'Rim Glow',
        defaultValue: DEFAULT_CUBE_SHOWCASE_PARAMS.rimGlow,
        min: 0.1,
        max: 1.5,
        step: 0.05,
      },
    ],
  },
  {
    key: 'motion',
    label: 'Rotation',
    parameters: [
      {
        type: 'number',
        key: 'spinSpeed',
        label: 'Spin Speed',
        defaultValue: DEFAULT_CUBE_SHOWCASE_PARAMS.spinSpeed,
        min: 0,
        max: 2,
        step: 0.05,
      },
    ],
  },
];

// Góc nhìn 3/4 hiển thị đồng thời mặt trước (+Z), mặt phải (+X) và mặt trên (+Y) cân đối trên 1:1 & 4:5 (BR-005).
export const CUBE_SHOWCASE_HERO_KEYFRAME: HeroKeyframe = {
  cameraPosition: [0, 0.15, 6.5],
  cameraTarget: [0, 0, 0],
  fovDeg: 36,
  presetPose: {
    elapsedSec: 1.5,
    pitchRad: 0.38,
    yawRad: -0.58,
    rollRad: 0.03,
  },
};

// Bản khai báo chuẩn thực thể ScenePreset cho Interactive 3D Cube Showcase hạng Pro (BR-004, TC-045).
export const CUBE_SHOWCASE_PRESET: ScenePreset = {
  id: CUBE_SHOWCASE_PRESET_ID,
  slug: CUBE_SHOWCASE_SLUG,
  nameEn: 'Interactive 3D Cube Showcase',
  nameVi: 'Khối lập phương 3D tương tác',
  category: '3d-showcase',
  tier: SCENE_PRESET_TIER.PRO,
  status: SCENE_PRESET_STATUS.ACTIVE,
  licenseVerified: true,
  licenseSource: 'MIT — VibeStage Original',
  schemaVersion: CUBE_SHOWCASE_SCHEMA_VERSION,
  parameterGroups: CUBE_SHOWCASE_PARAMETER_GROUPS,
  heroKeyframe: CUBE_SHOWCASE_HERO_KEYFRAME,
  createdAt: '2026-11-29T00:00:00.000Z',
};

// Kiểm tra và hợp nhất bản vá tham số Interactive 3D Cube Showcase theo lược đồ chuẩn (TC-003, TC-004).
export function resolveCubeShowcaseParams(
  patch: Partial<CubeShowcaseParams> | Record<string, unknown> | undefined,
  previous: CubeShowcaseParams = DEFAULT_CUBE_SHOWCASE_PARAMS,
): SceneParamUpdateResult<CubeShowcaseParams> {
  return resolvePresetParams(CUBE_SHOWCASE_PARAMETER_GROUPS, patch, previous);
}
