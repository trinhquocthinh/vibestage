import {
  SCENE_PRESET_STATUS,
  SCENE_PRESET_TIER,
  type HeroKeyframe,
  type ParameterGroups,
  type ScenePreset,
} from '@vibestage/contracts';
import type { ConwayLifeParams, SceneParamUpdateResult } from '../../types/sceneEngineTypes.js';
import { resolvePresetParams } from '../shared/resolvePresetParams.js';

export const CONWAY_LIFE_PRESET_ID = 'preset_conway_life';
export const CONWAY_LIFE_SLUG = 'conway-generative-life';
export const CONWAY_LIFE_SCHEMA_VERSION = 1;

export const CONWAY_LIFE_SWATCHES = ['#22C55E', '#FF5500', '#38BDF8', '#A855F7', '#FACC15'] as const;

export const DEFAULT_CONWAY_LIFE_PARAMS: ConwayLifeParams = {
  headline: 'AUTONOMOUS SYSTEMS IN MOTION',
  statusTag: 'B3/S23 // CELLULAR AUTOMATA',
  cellColor: '#22C55E',
  cellDensity: 0.32,
  simulationSpeed: 6,
  glowStrength: 0.75,
};

// 4 nhóm tham số chuẩn cho mẫu Conway Generative Background (BR-002..003, TC-045).
export const CONWAY_LIFE_PARAMETER_GROUPS: ParameterGroups = [
  {
    key: 'overlay',
    label: 'Editorial Copy',
    parameters: [
      {
        type: 'string',
        key: 'headline',
        label: 'System Headline',
        defaultValue: DEFAULT_CONWAY_LIFE_PARAMS.headline,
        maxLength: 44,
      },
      {
        type: 'string',
        key: 'statusTag',
        label: 'Automaton Tag',
        defaultValue: DEFAULT_CONWAY_LIFE_PARAMS.statusTag,
        maxLength: 32,
      },
    ],
  },
  {
    key: 'automaton',
    label: 'Automaton Rule',
    parameters: [
      {
        type: 'number',
        key: 'cellDensity',
        label: 'Initial Density',
        defaultValue: DEFAULT_CONWAY_LIFE_PARAMS.cellDensity,
        min: 0.12,
        max: 0.55,
        step: 0.04,
      },
      {
        type: 'number',
        key: 'simulationSpeed',
        label: 'Generations / Sec',
        defaultValue: DEFAULT_CONWAY_LIFE_PARAMS.simulationSpeed,
        min: 2,
        max: 14,
        step: 1,
      },
    ],
  },
  {
    key: 'palette',
    label: 'Cell Palette',
    parameters: [
      {
        type: 'color',
        key: 'cellColor',
        label: 'Phosphor Color',
        defaultValue: DEFAULT_CONWAY_LIFE_PARAMS.cellColor,
      },
    ],
  },
  {
    key: 'optics',
    label: 'Optical Bloom',
    parameters: [
      {
        type: 'number',
        key: 'glowStrength',
        label: 'Matrix Glow',
        defaultValue: DEFAULT_CONWAY_LIFE_PARAMS.glowStrength,
        min: 0.1,
        max: 1.4,
        step: 0.05,
      },
    ],
  },
];

// Khung hình chuẩn HeroKeyframe cố định tại thế hệ 12 cân đối cả 1:1, 4:5 và 16:9 (BR-005).
export const CONWAY_LIFE_HERO_KEYFRAME: HeroKeyframe = {
  cameraPosition: [0, 0, 5.8],
  cameraTarget: [0, 0, 0],
  fovDeg: 36,
  presetPose: {
    elapsedSec: 2,
    pitchRad: -0.05,
    yawRad: 0.09,
    rollRad: -0.015,
  },
};

// Bản khai báo thực thể ScenePreset cho Conway Generative Background (hạng Pro, BR-004, TC-045).
export const CONWAY_LIFE_PRESET: ScenePreset = {
  id: CONWAY_LIFE_PRESET_ID,
  slug: CONWAY_LIFE_SLUG,
  nameEn: 'Conway Generative Background',
  nameVi: 'Nền sinh thái Conway tự trị',
  category: 'generative-grid',
  tier: SCENE_PRESET_TIER.PRO,
  status: SCENE_PRESET_STATUS.ACTIVE,
  licenseVerified: true,
  licenseSource: 'MIT — VibeStage Original (Fonts: SIL OFL 1.1)',
  schemaVersion: CONWAY_LIFE_SCHEMA_VERSION,
  parameterGroups: CONWAY_LIFE_PARAMETER_GROUPS,
  heroKeyframe: CONWAY_LIFE_HERO_KEYFRAME,
  createdAt: '2026-12-01T00:00:00.000Z',
};

// Kiểm tra và hợp nhất bản vá tham số Conway Generative Background theo lược đồ chuẩn (TC-003, TC-004).
export function resolveConwayLifeParams(
  patch: Partial<ConwayLifeParams> | Record<string, unknown> | undefined,
  previous: ConwayLifeParams = DEFAULT_CONWAY_LIFE_PARAMS,
): SceneParamUpdateResult<ConwayLifeParams> {
  return resolvePresetParams(CONWAY_LIFE_PARAMETER_GROUPS, patch, previous);
}
