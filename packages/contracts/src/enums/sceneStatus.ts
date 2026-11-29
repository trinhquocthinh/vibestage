// Các trạng thái vòng đời hợp lệ của thực thể Scene (02-business-rules.md §3.1).

export const SCENE_STATUS = {
  DRAFT: 'draft',
  PUBLISHED: 'published',
  ARCHIVED_BY_DOWNGRADE: 'archived_by_downgrade',
  SUSPENDED: 'suspended',
} as const;

export type SceneStatus = (typeof SCENE_STATUS)[keyof typeof SCENE_STATUS];
