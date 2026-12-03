// Điểm vào 0-Zod dành cho trang công khai /stages/:handle (NFR-1, TC-054) — chỉ re-export hằng số, validator thuần và kiểu TypeScript.
export { ERROR_CODE, type ErrorCode } from './enums/errorCode.js';
export { SCENE_PRESET_TIER, type ScenePresetTier } from './enums/presetTier.js';
export { PRODUCT_EVENT_NAME, type ProductEventName } from './enums/productEventName.js';
export type { StageGridSpan } from './enums/stageGridSpan.js';
export { validateSafeUrl, type SafeUrlValidationResult } from './schemas/safeUrl.js';
export type { SceneParameterValue, SceneParameterValueMap } from './schemas/sceneParams.js';
export type { RemixedSceneDraftDto, RemixPublicSceneResponse } from './schemas/scene.js';
export type { PublicStageBlockDto, PublicStageViewDto } from './schemas/stageProfile.js';
