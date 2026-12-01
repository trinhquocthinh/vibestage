import type { ParameterGroups, PresetParameterMigrationStep } from '@vibestage/contracts';
import { CONWAY_LIFE_PRESET_ID, DEFAULT_CONWAY_LIFE_PARAMS } from '../conwayLife/conwayLifePreset.js';
import { CUBE_SHOWCASE_PRESET_ID, DEFAULT_CUBE_SHOWCASE_PARAMS } from '../cubeShowcase/cubeShowcasePreset.js';
import { DEFAULT_FLIP_CARD_PARAMS, FLIP_CARD_PRESET_ID } from '../flipCard/flipCardPreset.js';
import { DEFAULT_GLITCH_TYPE_PARAMS, GLITCH_TYPE_PRESET_ID } from '../glitchType/glitchTypePreset.js';
import { DEFAULT_POLAROID_FILM_PARAMS, POLAROID_FILM_PRESET_ID } from '../polaroidFilm/polaroidFilmPreset.js';
import {
  DEFAULT_TILT_CARD_PARAMS,
  TILT_CARD_PARAMETER_GROUPS,
  TILT_CARD_PRESET_ID,
} from '../tiltCard/tiltCardPreset.js';
import { DEFAULT_VARIABLE_FONT_PARAMS, VARIABLE_FONT_PRESET_ID } from '../variableFont/variableFontPreset.js';
import { DEFAULT_WIN95_CARD_PARAMS, WIN95_CARD_PRESET_ID } from '../win95Card/win95CardPreset.js';

export interface LegacySceneFixture {
  readonly presetId: string;
  readonly schemaVersion: number;
  readonly parameters: Record<string, unknown>;
}

export interface EvolutionSimulationFixture extends LegacySceneFixture {
  readonly expectedUpgradedParameters: Record<string, unknown>;
}

// Fixture chuẩn mọi phiên bản lịch sử của các ScenePreset đang hoạt động (NFR-9, TC-076).
export const ACTIVE_PRESET_VERSION_FIXTURES: readonly LegacySceneFixture[] = [
  { presetId: TILT_CARD_PRESET_ID, schemaVersion: 1, parameters: { ...DEFAULT_TILT_CARD_PARAMS } },
  { presetId: GLITCH_TYPE_PRESET_ID, schemaVersion: 1, parameters: { ...DEFAULT_GLITCH_TYPE_PARAMS } },
  { presetId: POLAROID_FILM_PRESET_ID, schemaVersion: 1, parameters: { ...DEFAULT_POLAROID_FILM_PARAMS } },
  { presetId: CUBE_SHOWCASE_PRESET_ID, schemaVersion: 1, parameters: { ...DEFAULT_CUBE_SHOWCASE_PARAMS } },
  { presetId: WIN95_CARD_PRESET_ID, schemaVersion: 1, parameters: { ...DEFAULT_WIN95_CARD_PARAMS } },
  { presetId: VARIABLE_FONT_PRESET_ID, schemaVersion: 1, parameters: { ...DEFAULT_VARIABLE_FONT_PARAMS } },
  { presetId: CONWAY_LIFE_PRESET_ID, schemaVersion: 1, parameters: { ...DEFAULT_CONWAY_LIFE_PARAMS } },
  { presetId: FLIP_CARD_PRESET_ID, schemaVersion: 1, parameters: { ...DEFAULT_FLIP_CARD_PARAMS } },
];

const TILT_CARD_V3_PARAMETER_GROUPS: ParameterGroups = [
  ...TILT_CARD_PARAMETER_GROUPS,
  {
    key: 'specular',
    label: 'Specular',
    parameters: [
      { type: 'boolean', key: 'specularHighlight', label: 'Specular Highlight', defaultValue: true },
    ],
  },
];

const TILT_CARD_EVOLUTION_STEPS: readonly PresetParameterMigrationStep[] = [
  {
    fromVersion: 1,
    toVersion: 2,
    migrate: ({ glow, ...rest }) => ({
      ...rest,
      lightIntensity: typeof glow === 'number' ? glow : 0.95,
    }),
  },
  {
    fromVersion: 2,
    toVersion: 3,
    migrate: (params) => ({
      ...params,
      specularHighlight: params.specularHighlight ?? true,
    }),
  },
];

// Bộ fixture mô phỏng tiến hóa đa chặng v1 (glow) -> v2 (lightIntensity) -> v3 (specularHighlight) theo SPEC-020.
export const EVOLUTION_SIMULATION_FIXTURES = {
  presetId: TILT_CARD_PRESET_ID,
  targetVersion: 3,
  targetParameterGroups: TILT_CARD_V3_PARAMETER_GROUPS,
  steps: TILT_CARD_EVOLUTION_STEPS,
  fixtures: [
    {
      presetId: TILT_CARD_PRESET_ID,
      schemaVersion: 1,
      parameters: {
        headline: 'Legacy Studio V1',
        roleTag: 'FOUNDING ENGINEER',
        accentColor: '#FF5500',
        glow: 1.15,
        tiltDepth: 0.72,
      },
      expectedUpgradedParameters: {
        headline: 'Legacy Studio V1',
        roleTag: 'FOUNDING ENGINEER',
        accentColor: '#FF5500',
        lightIntensity: 1.15,
        tiltDepth: 0.72,
        specularHighlight: true,
      },
    },
    {
      presetId: TILT_CARD_PRESET_ID,
      schemaVersion: 2,
      parameters: {
        headline: 'Studio V2',
        roleTag: 'DESIGN ENGINEER',
        accentColor: '#22D3EE',
        lightIntensity: 0.85,
        tiltDepth: 0.65,
      },
      expectedUpgradedParameters: {
        headline: 'Studio V2',
        roleTag: 'DESIGN ENGINEER',
        accentColor: '#22D3EE',
        lightIntensity: 0.85,
        tiltDepth: 0.65,
        specularHighlight: true,
      },
    },
  ] satisfies readonly EvolutionSimulationFixture[],
} as const;
