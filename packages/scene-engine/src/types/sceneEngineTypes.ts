import type { ErrorCode, HeroKeyframe, ParameterGroups } from '@vibestage/contracts';
import type * as THREE from 'three';

export type TiltCardParams = {
  readonly headline: string;
  readonly roleTag: string;
  readonly accentColor: string;
  readonly lightIntensity: number;
  readonly tiltDepth: number;
};

export type GlitchTypeParams = {
  readonly statement: string;
  readonly monoTag: string;
  readonly accentColor: string;
  readonly glitchIntensity: number;
  readonly waveSpeed: number;
};

export type PolaroidFilmParams = {
  readonly caption: string;
  readonly dateStamp: string;
  readonly filmTint: string;
  readonly grainAndWarmth: number;
  readonly floatTilt: number;
};

export type CubeShowcaseParams = {
  readonly primaryTitle: string;
  readonly secondaryMetric: string;
  readonly topBadge: string;
  readonly accentColor: string;
  readonly rimGlow: number;
  readonly spinSpeed: number;
};

export type Win95CardParams = {
  readonly windowTitle: string;
  readonly dialogMessage: string;
  readonly ctaLabel: string;
  readonly titleBarColor: string;
  readonly crtScanline: number;
  readonly floatDepth: number;
};

export type VariableFontParams = {
  readonly displayPhrase: string;
  readonly axisCaption: string;
  readonly inkColor: string;
  readonly weightAxis: number;
  readonly weightContrast: number;
  readonly waveAmplitude: number;
};

export type ConwayLifeParams = {
  readonly headline: string;
  readonly statusTag: string;
  readonly cellColor: string;
  readonly cellDensity: number;
  readonly simulationSpeed: number;
  readonly glowStrength: number;
};

export type FlipCardParams = {
  readonly profileName: string;
  readonly frontRole: string;
  readonly backHeadline: string;
  readonly backTag: string;
  readonly accentColor: string;
  readonly flipProgress: number;
  readonly autoFlipSpeed: number;
};

export interface Canvas2dContextLike {
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  font: string;
  textBaseline: CanvasTextBaseline;
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): CanvasGradient;
  createRadialGradient(
    x0: number,
    y0: number,
    r0: number,
    x1: number,
    y1: number,
    r1: number,
  ): CanvasGradient;
  fillRect(x: number, y: number, w: number, h: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number): void;
  stroke(): void;
  fill(): void;
  measureText(text: string): { readonly width: number };
  fillText(text: string, x: number, y: number): void;
  drawImage(
    image: CanvasImageSource | CanvasSurfaceLike,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): void;
  save?(): void;
  restore?(): void;
  closePath?(): void;
  quadraticCurveTo?(cpx: number, cpy: number, x: number, y: number): void;
}

export interface CanvasSurfaceLike {
  width: number;
  height: number;
  style?: { width: string; height: string; display: string };
  getContext(contextId: '2d'): Canvas2dContextLike | null;
  toBlob?: (callback: (blob: Blob | null) => void, type?: string, quality?: number) => void;
  remove?: () => void;
  addEventListener?: (type: string, listener: (event: Event) => void) => void;
  removeEventListener?: (type: string, listener: (event: Event) => void) => void;
}

export interface SceneContainerLike {
  readonly clientWidth: number;
  readonly clientHeight: number;
  appendChild(node: unknown): unknown;
}

export interface WebGLRendererLike {
  readonly domElement: CanvasSurfaceLike;
  setPixelRatio(value: number): void;
  getPixelRatio(): number;
  setSize(width: number, height: number, updateStyle?: boolean): void;
  setAnimationLoop(callback: ((time: number) => void) | null): void;
  render(scene: THREE.Object3D, camera: THREE.Camera): void;
  dispose(): void;
  forceContextLoss(): void;
  renderLists?: { dispose(): void };
}

export type SceneParamUpdateResult<TParams> =
  | { readonly ok: true; readonly params: TParams }
  | {
      readonly ok: false;
      readonly errorCode: ErrorCode;
      readonly fieldErrors: Record<string, string>;
      readonly params: TParams;
    };

export interface HeroKeyframeRenderer {
  renderAtHeroKeyframe(targetWidth: number, targetHeight: number): CanvasSurfaceLike;
}

export interface SceneEngineController<TParams> extends HeroKeyframeRenderer {
  readonly presetId: string;
  readonly slug: string;
  readonly schemaVersion: number;
  readonly parameterGroups: ParameterGroups;
  readonly defaultParams: TParams;
  readonly heroKeyframe: HeroKeyframe;
  getParams(): TParams;
  updateParams(patch: Partial<TParams> | Record<string, unknown>): SceneParamUpdateResult<TParams>;
  setPointerTilt(nx: number, ny: number): void;
  setReducedMotion(reduced: boolean): void;
  resize(width: number, height: number): void;
  dispose(): void;
}

export interface CreateSceneOptions<TParams> {
  readonly initialParams?: Partial<TParams> | Record<string, unknown> | undefined;
  readonly reducedMotion?: boolean | undefined;
  readonly devicePixelRatio?: number | undefined;
  readonly renderer?: WebGLRendererLike | undefined;
  readonly keepRendererAliveOnDispose?: boolean | undefined;
  readonly createRenderer?: (() => WebGLRendererLike) | undefined;
  readonly createCanvas?: (() => CanvasSurfaceLike) | undefined;
}

export type CreateTiltCardSceneOptions = CreateSceneOptions<TiltCardParams>;
export type CreateGlitchTypeSceneOptions = CreateSceneOptions<GlitchTypeParams>;
export type CreatePolaroidFilmSceneOptions = CreateSceneOptions<PolaroidFilmParams>;
export type CreateCubeShowcaseSceneOptions = CreateSceneOptions<CubeShowcaseParams>;
export type CreateWin95CardSceneOptions = CreateSceneOptions<Win95CardParams>;
export type CreateVariableFontSceneOptions = CreateSceneOptions<VariableFontParams>;
export type CreateConwayLifeSceneOptions = CreateSceneOptions<ConwayLifeParams>;
export type CreateFlipCardSceneOptions = CreateSceneOptions<FlipCardParams>;
