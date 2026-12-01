import {
  SCENE_PRESET_STATUS,
  SCENE_PRESET_TIER,
  type HeroKeyframe,
  type ParameterGroups,
  type ScenePreset,
} from '@vibestage/contracts';
import type { SceneParamUpdateResult, VariableFontParams } from '../../types/sceneEngineTypes.js';
import { resolvePresetParams } from '../shared/resolvePresetParams.js';

export const VARIABLE_FONT_PRESET_ID = 'preset_variable_font';
export const VARIABLE_FONT_SLUG = 'variable-kinetic-font';
export const VARIABLE_FONT_SCHEMA_VERSION = 1;

export const VARIABLE_FONT_SWATCHES = ['#FF5500', '#38BDF8', '#A3E635', '#F472B6', '#FAFAFA'] as const;

export const DEFAULT_VARIABLE_FONT_PARAMS: VariableFontParams = {
  displayPhrase: 'VARIABLE MOTION',
  axisCaption: 'WGHT 100-900 // INTER VAR',
  inkColor: '#FF5500',
  weightAxis: 800,
  weightContrast: 0.75,
  waveAmplitude: 0.65,
};

// 4 nhóm tham số chuẩn cho mẫu Variable Kinetic Font (BR-002..003, TC-045).
export const VARIABLE_FONT_PARAMETER_GROUPS: ParameterGroups = [
  {
    key: 'specimen',
    label: 'Specimen Copy',
    parameters: [
      {
        type: 'string',
        key: 'displayPhrase',
        label: 'Kinetic Phrase',
        defaultValue: DEFAULT_VARIABLE_FONT_PARAMS.displayPhrase,
        maxLength: 36,
      },
      {
        type: 'string',
        key: 'axisCaption',
        label: 'Axis Readout',
        defaultValue: DEFAULT_VARIABLE_FONT_PARAMS.axisCaption,
        maxLength: 34,
      },
    ],
  },
  {
    key: 'axis',
    label: 'Variable Axis',
    parameters: [
      {
        type: 'number',
        key: 'weightAxis',
        label: 'Weight Peak',
        defaultValue: DEFAULT_VARIABLE_FONT_PARAMS.weightAxis,
        min: 200,
        max: 900,
        step: 25,
      },
      {
        type: 'number',
        key: 'weightContrast',
        label: 'Weight Contrast',
        defaultValue: DEFAULT_VARIABLE_FONT_PARAMS.weightContrast,
        min: 0,
        max: 1,
        step: 0.05,
      },
    ],
  },
  {
    key: 'palette',
    label: 'Ink Palette',
    parameters: [
      {
        type: 'color',
        key: 'inkColor',
        label: 'Highlight Ink',
        defaultValue: DEFAULT_VARIABLE_FONT_PARAMS.inkColor,
      },
    ],
  },
  {
    key: 'kinetics',
    label: 'Ribbon Wave',
    parameters: [
      {
        type: 'number',
        key: 'waveAmplitude',
        label: 'Wave Amplitude',
        defaultValue: DEFAULT_VARIABLE_FONT_PARAMS.waveAmplitude,
        min: 0,
        max: 1,
        step: 0.05,
      },
    ],
  },
];

// Khung hình chuẩn HeroKeyframe giúp xuất tĩnh sắc nét trên cả tỷ lệ 1:1, 4:5 và 16:9 (BR-005).
export const VARIABLE_FONT_HERO_KEYFRAME: HeroKeyframe = {
  cameraPosition: [0, 0, 5.85],
  cameraTarget: [0, 0, 0],
  fovDeg: 36,
  presetPose: {
    elapsedSec: 1.45,
    pitchRad: -0.06,
    yawRad: 0.11,
    rollRad: -0.02,
  },
};

// Bản khai báo thực thể ScenePreset cho Variable Kinetic Font (BR-004, TC-045).
export const VARIABLE_FONT_PRESET: ScenePreset = {
  id: VARIABLE_FONT_PRESET_ID,
  slug: VARIABLE_FONT_SLUG,
  nameEn: 'Variable Kinetic Font',
  nameVi: 'Chữ biến thiên động học',
  category: 'kinetic-type',
  tier: SCENE_PRESET_TIER.FREE,
  status: SCENE_PRESET_STATUS.ACTIVE,
  licenseVerified: true,
  licenseSource: 'MIT — VibeStage Original (Fonts: SIL OFL 1.1)',
  schemaVersion: VARIABLE_FONT_SCHEMA_VERSION,
  parameterGroups: VARIABLE_FONT_PARAMETER_GROUPS,
  heroKeyframe: VARIABLE_FONT_HERO_KEYFRAME,
  createdAt: '2026-12-01T00:00:00.000Z',
};

// Kiểm tra và hợp nhất bản vá tham số Variable Kinetic Font theo lược đồ chuẩn (TC-003, TC-004).
export function resolveVariableFontParams(
  patch: Partial<VariableFontParams> | Record<string, unknown> | undefined,
  previous: VariableFontParams = DEFAULT_VARIABLE_FONT_PARAMS,
): SceneParamUpdateResult<VariableFontParams> {
  return resolvePresetParams(VARIABLE_FONT_PARAMETER_GROUPS, patch, previous);
}
