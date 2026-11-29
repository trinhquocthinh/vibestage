// Hạng thương mại của mẫu cảnh gốc ScenePreset (BR-009, BR-015).

export const SCENE_PRESET_TIER = {
  FREE: 'free',
  PRO: 'pro',
} as const;

export type ScenePresetTier = (typeof SCENE_PRESET_TIER)[keyof typeof SCENE_PRESET_TIER];
