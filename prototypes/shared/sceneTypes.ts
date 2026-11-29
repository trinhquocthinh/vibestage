// Hợp đồng kiểu dữ liệu dùng chung cho 3 nguyên mẫu Three.js tại Epic G0.

export type PresetId = 'tilt-card' | 'glitch-type' | 'polaroid';

export type AccentPaletteColor = '#FF5500' | '#22D3EE' | '#4ADE80' | '#FBBF24' | '#FAFAFA';

export type SceneParamRecord = Record<string, string | number | undefined>;

export interface ParameterControlSpec {
  readonly key: string;
  readonly label: string;
  readonly group: string;
  readonly kind: 'text' | 'color' | 'range';
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  readonly maxLength?: number;
  readonly swatches?: readonly AccentPaletteColor[];
}

export interface HeroKeyframeSpec {
  readonly elapsedSec: number;
  readonly pitchRad: number;
  readonly yawRad: number;
  readonly rollRad: number;
}

export interface PrototypeSceneController<TParams extends SceneParamRecord> {
  readonly id: PresetId;
  readonly title: string;
  readonly tier: 'free' | 'pro';
  readonly controls: readonly ParameterControlSpec[];
  readonly defaultParams: TParams;
  readonly heroKeyframe: HeroKeyframeSpec;
  getParams(): TParams;
  updateParams(patch: Partial<TParams>): void;
  setPointerTilt(nx: number, ny: number): void;
  setReducedMotion(reduced: boolean): void;
  resize(width: number, height: number): void;
  renderAtHeroKeyframe(targetWidth: number, targetHeight: number): HTMLCanvasElement;
  dispose(): void;
}

export function mergeDefinedParams<TParams extends SceneParamRecord>(
  base: TParams,
  patch?: Partial<TParams>,
): TParams {
  if (!patch) return { ...base };
  const next: Record<string, string | number | undefined> = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) {
      next[key] = value;
    }
  }
  return next as TParams;
}
