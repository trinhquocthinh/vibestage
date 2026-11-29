// Các trạng thái vòng đời hợp lệ của mẫu cảnh gốc ScenePreset (BR-004, BR-006).

export const SCENE_PRESET_STATUS = {
  DRAFT: 'draft',
  ACTIVE: 'active',
  DEPRECATED: 'deprecated',
} as const;

export type ScenePresetStatus = (typeof SCENE_PRESET_STATUS)[keyof typeof SCENE_PRESET_STATUS];
