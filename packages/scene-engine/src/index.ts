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
export {
  CONWAY_LIFE_FRAGMENT_SHADER,
  CONWAY_LIFE_VERTEX_SHADER,
} from './presets/conwayLife/buildConwayLifeStage.js';
export { createConwayLifeScene } from './presets/conwayLife/createConwayLifeScene.js';
export {
  CONWAY_GRID_COLS,
  CONWAY_GRID_ROWS,
  CONWAY_HERO_GENERATIONS,
  createConwayAutomaton,
  createHeroConwaySnapshot,
  stepB3S23Raw,
  type ConwayAutomatonInstance,
  type ConwayBoardSnapshot,
} from './presets/conwayLife/conwayAutomaton.js';
export {
  CONWAY_LIFE_HERO_KEYFRAME,
  CONWAY_LIFE_PARAMETER_GROUPS,
  CONWAY_LIFE_PRESET,
  CONWAY_LIFE_PRESET_ID,
  CONWAY_LIFE_SCHEMA_VERSION,
  CONWAY_LIFE_SLUG,
  CONWAY_LIFE_SWATCHES,
  DEFAULT_CONWAY_LIFE_PARAMS,
  resolveConwayLifeParams,
} from './presets/conwayLife/conwayLifePreset.js';
export { paintConwayLifeSurface } from './presets/conwayLife/paintConwayLifeSurface.js';
export { createCubeShowcaseScene } from './presets/cubeShowcase/createCubeShowcaseScene.js';
export {
  CUBE_SHOWCASE_HERO_KEYFRAME,
  CUBE_SHOWCASE_PARAMETER_GROUPS,
  CUBE_SHOWCASE_PRESET,
  CUBE_SHOWCASE_PRESET_ID,
  CUBE_SHOWCASE_SCHEMA_VERSION,
  CUBE_SHOWCASE_SLUG,
  CUBE_SHOWCASE_SWATCHES,
  DEFAULT_CUBE_SHOWCASE_PARAMS,
  resolveCubeShowcaseParams,
} from './presets/cubeShowcase/cubeShowcasePreset.js';
export {
  CUBE_SHOWCASE_FRAGMENT_SHADER,
  CUBE_SHOWCASE_VERTEX_SHADER,
} from './presets/cubeShowcase/cubeShowcaseShader.js';
export {
  paintCubeFrontFace,
  paintCubeRightFace,
  paintCubeStructuralFace,
  paintCubeTopFace,
} from './presets/cubeShowcase/paintCubeShowcaseSurface.js';
export { createGlitchTypeScene } from './presets/glitchType/createGlitchTypeScene.js';
export {
  DEFAULT_GLITCH_TYPE_PARAMS,
  GLITCH_TYPE_HERO_KEYFRAME,
  GLITCH_TYPE_PARAMETER_GROUPS,
  GLITCH_TYPE_PRESET,
  GLITCH_TYPE_PRESET_ID,
  GLITCH_TYPE_SCHEMA_VERSION,
  GLITCH_TYPE_SLUG,
  GLITCH_TYPE_SWATCHES,
  resolveGlitchTypeParams,
} from './presets/glitchType/glitchTypePreset.js';
export {
  GLITCH_TYPE_FRAGMENT_SHADER,
  GLITCH_TYPE_VERTEX_SHADER,
} from './presets/glitchType/glitchTypeShader.js';
export { paintGlitchTypeSurface } from './presets/glitchType/paintGlitchTypeSurface.js';
export {
  EPIC2_SCENE_PRESETS,
  mountPresetScene,
  type AnyPresetSceneController,
} from './presets/mountPresetScene.js';
export {
  ACTIVE_PRESET_VERSION_FIXTURES,
  EVOLUTION_SIMULATION_FIXTURES,
  type EvolutionSimulationFixture,
  type LegacySceneFixture,
} from './presets/migrations/legacySceneFixtures.js';
export {
  assertPublishablePresetMigrations,
  SCENE_ENGINE_PRESET_MIGRATIONS,
  upgradePresetSceneParameters,
  type PresetMigrationManifest,
} from './presets/migrations/presetMigrations.js';
export { createPolaroidFilmScene } from './presets/polaroidFilm/createPolaroidFilmScene.js';
export {
  paintPolaroidPaperMargin,
  paintPolaroidPhotoArtwork,
} from './presets/polaroidFilm/paintPolaroidFilmSurface.js';
export {
  DEFAULT_POLAROID_FILM_PARAMS,
  POLAROID_FILM_HERO_KEYFRAME,
  POLAROID_FILM_PARAMETER_GROUPS,
  POLAROID_FILM_PRESET,
  POLAROID_FILM_PRESET_ID,
  POLAROID_FILM_SCHEMA_VERSION,
  POLAROID_FILM_SLUG,
  POLAROID_FILM_SWATCHES,
  resolvePolaroidFilmParams,
} from './presets/polaroidFilm/polaroidFilmPreset.js';
export {
  POLAROID_FILM_FRAGMENT_SHADER,
  POLAROID_FILM_VERTEX_SHADER,
} from './presets/polaroidFilm/polaroidFilmShader.js';
export { createTiltCardScene } from './presets/tiltCard/createTiltCardScene.js';
export { paintTiltCardSurface } from './presets/tiltCard/paintTiltCardSurface.js';
export {
  DEFAULT_TILT_CARD_PARAMS,
  resolveTiltCardParams,
  TILT_CARD_HERO_KEYFRAME,
  TILT_CARD_PARAMETER_GROUPS,
  TILT_CARD_PRESET,
  TILT_CARD_PRESET_ID,
  TILT_CARD_SCHEMA_VERSION,
  TILT_CARD_SLUG,
  TILT_CARD_SWATCHES,
} from './presets/tiltCard/tiltCardPreset.js';
export { TILT_CARD_FRAGMENT_SHADER, TILT_CARD_VERTEX_SHADER } from './presets/tiltCard/tiltCardShader.js';
export { createVariableFontScene } from './presets/variableFont/createVariableFontScene.js';
export { paintVariableFontSurface } from './presets/variableFont/paintVariableFontSurface.js';
export {
  DEFAULT_VARIABLE_FONT_PARAMS,
  resolveVariableFontParams,
  VARIABLE_FONT_HERO_KEYFRAME,
  VARIABLE_FONT_PARAMETER_GROUPS,
  VARIABLE_FONT_PRESET,
  VARIABLE_FONT_PRESET_ID,
  VARIABLE_FONT_SCHEMA_VERSION,
  VARIABLE_FONT_SLUG,
  VARIABLE_FONT_SWATCHES,
} from './presets/variableFont/variableFontPreset.js';
export {
  VARIABLE_FONT_FRAGMENT_SHADER,
  VARIABLE_FONT_VERTEX_SHADER,
} from './presets/variableFont/variableFontShader.js';
export { createWin95CardScene } from './presets/win95Card/createWin95CardScene.js';
export { paintWin95CardSurface } from './presets/win95Card/paintWin95CardSurface.js';
export {
  DEFAULT_WIN95_CARD_PARAMS,
  resolveWin95CardParams,
  WIN95_CARD_HERO_KEYFRAME,
  WIN95_CARD_PARAMETER_GROUPS,
  WIN95_CARD_PRESET,
  WIN95_CARD_PRESET_ID,
  WIN95_CARD_SCHEMA_VERSION,
  WIN95_CARD_SLUG,
  WIN95_CARD_SWATCHES,
} from './presets/win95Card/win95CardPreset.js';
export { WIN95_CARD_FRAGMENT_SHADER, WIN95_CARD_VERTEX_SHADER } from './presets/win95Card/win95CardShader.js';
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
  ConwayLifeParams,
  CreateConwayLifeSceneOptions,
  CreateCubeShowcaseSceneOptions,
  CreateGlitchTypeSceneOptions,
  CreatePolaroidFilmSceneOptions,
  CreateSceneOptions,
  CreateTiltCardSceneOptions,
  CreateVariableFontSceneOptions,
  CreateWin95CardSceneOptions,
  CubeShowcaseParams,
  GlitchTypeParams,
  HeroKeyframeRenderer,
  PolaroidFilmParams,
  SceneContainerLike,
  SceneEngineController,
  SceneParamUpdateResult,
  TiltCardParams,
  VariableFontParams,
  WebGLRendererLike,
  Win95CardParams,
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
