import {
  SCENE_PRESET_STATUS,
  SCENE_PRESET_TIER,
  type HeroKeyframe,
  type ParameterGroups,
  type ScenePreset,
} from '@vibestage/contracts';
import type { GlitchTypeParams, SceneParamUpdateResult } from '../../types/sceneEngineTypes.js';
import { resolvePresetParams } from '../shared/resolvePresetParams.js';

export const GLITCH_TYPE_PRESET_ID = 'preset_glitch_type';
export const GLITCH_TYPE_SLUG = 'glitch-kinetic-type';
export const GLITCH_TYPE_SCHEMA_VERSION = 1;

export const GLITCH_TYPE_SWATCHES = ['#FF5500', '#22D3EE', '#4ADE80', '#FBBF24', '#FAFAFA'] as const;

export const DEFAULT_GLITCH_TYPE_PARAMS: GlitchTypeParams = {
  statement: 'SHIP VISUALS NOT SLOP',
  monoTag: 'KINETIC // 60FPS WEBGL',
  accentColor: '#FF5500',
  glitchIntensity: 0.55,
  waveSpeed: 1,
};

// 4 nhóm tham số chuẩn cho mẫu Glitch Kinetic Type (BR-002..003, TC-045).
export const GLITCH_TYPE_PARAMETER_GROUPS: ParameterGroups = [
  {
    key: 'typography',
    label: 'Typography',
    parameters: [
      {
        type: 'string',
        key: 'statement',
        label: 'Kinetic Headline',
        defaultValue: DEFAULT_GLITCH_TYPE_PARAMS.statement,
        maxLength: 42,
      },
      {
        type: 'string',
        key: 'monoTag',
        label: 'Mono Sub-label',
        defaultValue: DEFAULT_GLITCH_TYPE_PARAMS.monoTag,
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
        label: 'Signal Color',
        defaultValue: DEFAULT_GLITCH_TYPE_PARAMS.accentColor,
      },
    ],
  },
  {
    key: 'glitch',
    label: 'Glitch',
    parameters: [
      {
        type: 'number',
        key: 'glitchIntensity',
        label: 'Slice & Chroma',
        defaultValue: DEFAULT_GLITCH_TYPE_PARAMS.glitchIntensity,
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
        key: 'waveSpeed',
        label: 'Pulse Cadence',
        defaultValue: DEFAULT_GLITCH_TYPE_PARAMS.waveSpeed,
        min: 0.2,
        max: 2,
        step: 0.1,
      },
    ],
  },
];

// Khung hình chuẩn HeroKeyframe để xuất tĩnh sắc nét cho Glitch Kinetic Type (BR-005).
export const GLITCH_TYPE_HERO_KEYFRAME: HeroKeyframe = {
  cameraPosition: [0, 0, 5.35],
  cameraTarget: [0, 0, 0],
  fovDeg: 36,
  presetPose: {
    elapsedSec: 1.35,
    pitchRad: 0.04,
    yawRad: -0.07,
    rollRad: 0,
  },
};

// Bản khai báo chuẩn thực thể ScenePreset cho Glitch Kinetic Type (BR-004, TC-045).
export const GLITCH_TYPE_PRESET: ScenePreset = {
  id: GLITCH_TYPE_PRESET_ID,
  slug: GLITCH_TYPE_SLUG,
  nameEn: 'Glitch Kinetic Type',
  nameVi: 'Chữ chuyển động Glitch',
  category: 'kinetic-type',
  tier: SCENE_PRESET_TIER.FREE,
  status: SCENE_PRESET_STATUS.ACTIVE,
  licenseVerified: true,
  licenseSource: 'MIT — VibeStage Original',
  schemaVersion: GLITCH_TYPE_SCHEMA_VERSION,
  parameterGroups: GLITCH_TYPE_PARAMETER_GROUPS,
  heroKeyframe: GLITCH_TYPE_HERO_KEYFRAME,
  createdAt: '2026-11-29T00:00:00.000Z',
};

// Kiểm tra và hợp nhất bản vá tham số Glitch Kinetic Type theo lược đồ chuẩn (TC-003, TC-004).
export function resolveGlitchTypeParams(
  patch: Partial<GlitchTypeParams> | Record<string, unknown> | undefined,
  previous: GlitchTypeParams = DEFAULT_GLITCH_TYPE_PARAMS,
): SceneParamUpdateResult<GlitchTypeParams> {
  return resolvePresetParams(GLITCH_TYPE_PARAMETER_GROUPS, patch, previous);
}
