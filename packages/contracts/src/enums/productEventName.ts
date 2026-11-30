// Danh mục 10 sự kiện phễu ẩn danh cố định theo SPEC-017 & BR-050 (cấm dùng TS enum).
export const PRODUCT_EVENT_NAME = {
  PRESET_OPENED: 'preset_opened',
  PARAM_CHANGED_FIRST: 'param_changed_first',
  SOCIAL_EXPORT_COMMITTED: 'social_export_committed',
  SCENE_SAVED: 'scene_saved',
  SIGNUP_COMPLETED: 'signup_completed',
  STAGE_PUBLISHED: 'stage_published',
  REMIX_CLICKED: 'remix_clicked',
  REMIX_COMPLETED: 'remix_completed',
  PRO_INTENT_CLICKED: 'pro_intent_clicked',
  BADGE_CLICKED: 'badge_clicked',
} as const;

export type ProductEventName = (typeof PRODUCT_EVENT_NAME)[keyof typeof PRODUCT_EVENT_NAME];
