import type {
  AccentPaletteColor,
  HeroKeyframeSpec,
  ParameterControlSpec,
} from '../shared/sceneTypes.ts';

export interface PolaroidParams extends Record<string, string | number> {
  caption: string;
  dateStamp: string;
  filmTint: AccentPaletteColor;
  grainAndWarmth: number;
  floatTilt: number;
}

export const POLAROID_SWATCHES: readonly AccentPaletteColor[] = [
  '#FF5500',
  '#FBBF24',
  '#22D3EE',
  '#4ADE80',
  '#FAFAFA',
];

export const DEFAULT_POLAROID_PARAMS: PolaroidParams = {
  caption: 'Late night studio build · Tokyo',
  dateStamp: 'NOV 29 · 2026',
  filmTint: '#FF5500',
  grainAndWarmth: 0.65,
  floatTilt: 0.7,
};

export const POLAROID_CONTROLS: readonly ParameterControlSpec[] = [
  {
    key: 'caption',
    label: 'Frame Caption',
    group: 'Story',
    kind: 'text',
    maxLength: 44,
  },
  {
    key: 'dateStamp',
    label: 'Date Stamp',
    group: 'Story',
    kind: 'text',
    maxLength: 20,
  },
  {
    key: 'filmTint',
    label: 'Emulsion Tone',
    group: 'Film',
    kind: 'color',
    swatches: POLAROID_SWATCHES,
  },
  {
    key: 'grainAndWarmth',
    label: 'Grain & Warmth',
    group: 'Film',
    kind: 'range',
    min: 0.0,
    max: 1.0,
    step: 0.05,
  },
  {
    key: 'floatTilt',
    label: 'Paper Float Tilt',
    group: 'Motion',
    kind: 'range',
    min: 0.0,
    max: 1.0,
    step: 0.05,
  },
];

export const POLAROID_HERO_KEYFRAME: HeroKeyframeSpec = {
  elapsedSec: 1.2,
  pitchRad: -0.07,
  yawRad: 0.17,
  rollRad: -0.078,
};
