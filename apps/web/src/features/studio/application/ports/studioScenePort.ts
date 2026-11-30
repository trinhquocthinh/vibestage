import type { SceneParameterValueMap } from '@vibestage/contracts';

export interface MountStudioSceneOptions {
  readonly presetId: string;
  readonly initialParams: SceneParameterValueMap;
  readonly reducedMotion: boolean;
}

export interface MountedStudioScene {
  updateParams(params: SceneParameterValueMap): void;
  setPointerTilt(nx: number, ny: number): void;
  setReducedMotion(reduced: boolean): void;
  resize(width: number, height: number): void;
  capturePosterBlob(): Promise<Blob>;
  dispose(): void;
}

export interface StudioScenePort {
  mount(container: HTMLElement, options: MountStudioSceneOptions): Promise<MountedStudioScene>;
}
