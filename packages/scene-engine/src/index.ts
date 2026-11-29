export {
  CornerSignatureValidationError,
  drawCornerSignature,
  MAX_CUSTOM_HANDLE_LENGTH,
  PLATFORM_SIGNATURE_LABEL,
  validateCustomSignatureHandle,
  type CornerSignatureBounds,
  type CornerSignatureDrawResult,
  type CornerSignatureRenderConfig,
  type SignatureValidationResult,
} from './canvas2d/drawCornerSignature.js';
export {
  DEFAULT_POSTER_HEIGHT,
  DEFAULT_POSTER_QUALITY,
  DEFAULT_POSTER_WIDTH,
  MAX_EXPORT_DIMENSION,
  renderHeroPoster,
  type RenderHeroPosterOptions,
} from './canvas2d/renderHeroPoster.js';
export {
  composeSocialSlideCanvas,
  DEFAULT_SOCIAL_MIME_TYPE,
  DEFAULT_SOCIAL_QUALITY,
  renderSocialSlide,
  resolveSocialSlideResolution,
  SOCIAL_SLIDE_BACKGROUND,
  type ComposeSocialSlideOptions,
  type ComposeSocialSlideResult,
  type RenderSocialSlideOptions,
  type RenderSocialSlideResult,
  type SocialSlideController,
  type SocialSlideOverrides,
  type SocialSlideResolution,
} from './canvas2d/renderSocialSlide.js';
export { createTiltCardScene } from './presets/tiltCard/createTiltCardScene.js';
export { paintTiltCardSurface } from './presets/tiltCard/paintTiltCardSurface.js';
export {
  DEFAULT_TILT_CARD_PARAMS,
  resolveTiltCardParams,
  TILT_CARD_HERO_KEYFRAME,
  TILT_CARD_PARAMETER_GROUPS,
  TILT_CARD_PRESET_ID,
  TILT_CARD_SLUG,
  TILT_CARD_SWATCHES,
} from './presets/tiltCard/tiltCardPreset.js';
export { TILT_CARD_FRAGMENT_SHADER, TILT_CARD_VERTEX_SHADER } from './presets/tiltCard/tiltCardShader.js';
export {
  createBrowserTiltSensorEnvironment,
  createTiltController,
  DEFAULT_MAX_TILT_DEG,
  type CreateTiltControllerOptions,
  type EnableTiltResult,
  type TiltController,
  type TiltFallbackReason,
  type TiltOrientationReading,
  type TiltPointerBounds,
  type TiltSensorEnvironment,
} from './sensor/createTiltController.js';
export { SCENE_INPUT_MODE, type SceneInputMode } from './sensor/sceneInputMode.js';
export type {
  Canvas2dContextLike,
  CanvasSurfaceLike,
  CreateTiltCardSceneOptions,
  HeroKeyframeRenderer,
  SceneContainerLike,
  SceneEngineController,
  SceneParamUpdateResult,
  TiltCardParams,
  WebGLRendererLike,
} from './types/sceneEngineTypes.js';
export { clampFrameDelta } from './webgl/clampFrameDelta.js';
export {
  disposeSceneResources,
  type DisposedResourceStats,
  type DisposeSceneResourcesOptions,
} from './webgl/disposeSceneResources.js';
export { disposeObjectSubtree, disposeThreeRenderer } from './webgl/disposeThreeScene.js';
export {
  createWebGLContextManager,
  MAX_ACTIVE_WEBGL_CONTEXTS,
  type WebGLAcquireOptions,
  type WebGLContextLostEvent,
  type WebGLContextManager,
  type WebGLContextManagerOptions,
  type WebGLContextMetrics,
  type WebGLEvictionReason,
  type WebGLLease,
  type WebGLMountContext,
} from './webgl/webGLContextManager.js';
