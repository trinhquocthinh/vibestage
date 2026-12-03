import { z } from 'zod';

// Các trạng thái hiển thị hợp lệ của thực thể StageBlock trên lưới hồ sơ (SPEC-007, BR-014).
export const STAGE_BLOCK_STATUS = {
  PUBLISHED: 'published',
  ARCHIVED_BY_DOWNGRADE: 'archived_by_downgrade',
} as const;

export type StageBlockStatus = (typeof STAGE_BLOCK_STATUS)[keyof typeof STAGE_BLOCK_STATUS];

export const StageBlockStatusSchema = z.enum([
  STAGE_BLOCK_STATUS.PUBLISHED,
  STAGE_BLOCK_STATUS.ARCHIVED_BY_DOWNGRADE,
]);
