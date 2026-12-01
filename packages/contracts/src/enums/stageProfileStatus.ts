import { z } from 'zod';

// Các trạng thái vòng đời hợp lệ của thực thể StageProfile (04-sdd.md SPEC-007, BR-028).
export const STAGE_PROFILE_STATUS = {
  DRAFT: 'draft',
  PUBLISHED: 'published',
  SUSPENDED: 'suspended',
} as const;

export type StageProfileStatus = (typeof STAGE_PROFILE_STATUS)[keyof typeof STAGE_PROFILE_STATUS];

export const StageProfileStatusSchema = z.enum([
  STAGE_PROFILE_STATUS.DRAFT,
  STAGE_PROFILE_STATUS.PUBLISHED,
  STAGE_PROFILE_STATUS.SUSPENDED,
]);
