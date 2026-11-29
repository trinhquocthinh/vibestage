import type {
  AccentPaletteColor,
  HeroKeyframeSpec,
  ParameterControlSpec,
} from '../shared/sceneTypes.ts';

export interface GlitchTypeParams extends Record<string, string | number> {
  statement: string;
  monoTag: string;
  accentColor: AccentPaletteColor;
  glitchIntensity: number;
  waveSpeed: number;
}

export const GLITCH_TYPE_SWATCHES: readonly AccentPaletteColor[] = [
  '#FF5500',
  '#22D3EE',
  '#4ADE80',
  '#FBBF24',
  '#FAFAFA',
];

export const DEFAULT_GLITCH_TYPE_PARAMS: GlitchTypeParams = {
  statement: 'SHIP VISUALS NOT SLOP',
  monoTag: 'KINETIC // 60FPS WEBGL',
  accentColor: '#FF5500',
  glitchIntensity: 0.55,
  waveSpeed: 1.0,
};

export const GLITCH_TYPE_CONTROLS: readonly ParameterControlSpec[] = [
  {
    key: 'statement',
    label: 'Kinetic Headline',
    group: 'Typography',
    kind: 'text',
    maxLength: 42,
  },
  {
    key: 'monoTag',
    label: 'Mono Sub-label',
    group: 'Typography',
    kind: 'text',
    maxLength: 32,
  },
  {
    key: 'accentColor',
    label: 'Signal Color',
    group: 'Palette',
    kind: 'color',
    swatches: GLITCH_TYPE_SWATCHES,
  },
  {
    key: 'glitchIntensity',
    label: 'Slice & Chroma',
    group: 'Glitch',
    kind: 'range',
    min: 0.0,
    max: 1.0,
    step: 0.05,
  },
  {
    key: 'waveSpeed',
    label: 'Pulse Cadence',
    group: 'Motion',
    kind: 'range',
    min: 0.2,
    max: 2.0,
    step: 0.1,
  },
];

export const GLITCH_TYPE_HERO_KEYFRAME: HeroKeyframeSpec = {
  elapsedSec: 1.35,
  pitchRad: 0.04,
  yawRad: -0.07,
  rollRad: 0.0,
};
