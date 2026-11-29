import type {
  AccentPaletteColor,
  HeroKeyframeSpec,
  ParameterControlSpec,
} from '../shared/sceneTypes.ts';

export interface TiltCardParams extends Record<string, string | number> {
  headline: string;
  roleTag: string;
  accentColor: AccentPaletteColor;
  lightIntensity: number;
  tiltDepth: number;
}

export const TILT_CARD_SWATCHES: readonly AccentPaletteColor[] = [
  '#FF5500',
  '#22D3EE',
  '#4ADE80',
  '#FBBF24',
  '#FAFAFA',
];

export const DEFAULT_TILT_CARD_PARAMS: TiltCardParams = {
  headline: 'Design Engineer & Creative Builder',
  roleTag: 'AVAILABLE FOR Q4 PROJECTS',
  accentColor: '#FF5500',
  lightIntensity: 0.95,
  tiltDepth: 0.75,
};

export const TILT_CARD_CONTROLS: readonly ParameterControlSpec[] = [
  {
    key: 'headline',
    label: 'Card Headline',
    group: 'Copy',
    kind: 'text',
    maxLength: 56,
  },
  {
    key: 'roleTag',
    label: 'Status Badge',
    group: 'Copy',
    kind: 'text',
    maxLength: 32,
  },
  {
    key: 'accentColor',
    label: 'Accent Light',
    group: 'Palette',
    kind: 'color',
    swatches: TILT_CARD_SWATCHES,
  },
  {
    key: 'lightIntensity',
    label: 'Glass Specular',
    group: 'Lighting',
    kind: 'range',
    min: 0.2,
    max: 1.4,
    step: 0.05,
  },
  {
    key: 'tiltDepth',
    label: '3D Tilt Depth',
    group: 'Motion',
    kind: 'range',
    min: 0.0,
    max: 1.0,
    step: 0.05,
  },
];

export const TILT_CARD_HERO_KEYFRAME: HeroKeyframeSpec = {
  elapsedSec: 1.65,
  pitchRad: -0.14,
  yawRad: 0.22,
  rollRad: -0.04,
};
