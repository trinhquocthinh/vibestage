import type {
  EffectiveCornerSignatureDto,
  SceneParameterValueMap,
  SocialAspectRatio,
  SocialExportScale,
} from '@vibestage/contracts';

export interface MountStudioSceneOptions {
  readonly presetId: string;
  readonly initialParams: SceneParameterValueMap;
  readonly reducedMotion: boolean;
}

export interface RenderStudioSocialSlideInput {
  readonly aspectRatio: SocialAspectRatio;
  readonly scale: SocialExportScale;
  readonly width: number;
  readonly height: number;
  readonly slideParameters: SceneParameterValueMap;
  readonly body?: string | undefined;
  readonly signature: EffectiveCornerSignatureDto;
  readonly mimeType?: 'image/png' | 'image/webp' | undefined;
}

export interface RenderedStudioSocialSlide {
  readonly blob: Blob;
  readonly width: number;
  readonly height: number;
  readonly mimeType: 'image/png' | 'image/webp';
}

export interface MountedStudioScene {
  updateParams(params: SceneParameterValueMap): void;
  setPointerTilt(nx: number, ny: number): void;
  setTiltSensorEnabled?(enabled: boolean): Promise<boolean>;
  setReducedMotion(reduced: boolean): void;
  resize(width: number, height: number): void;
  capturePosterBlob(): Promise<Blob>;
  renderSocialSlide?(input: RenderStudioSocialSlideInput): Promise<RenderedStudioSocialSlide>;
  dispose(): void;
}

export interface StudioScenePort {
  mount(container: HTMLElement, options: MountStudioSceneOptions): Promise<MountedStudioScene>;
}
