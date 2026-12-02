import { z } from 'zod';
import { StageBlockStatusSchema } from '../enums/stageBlockStatus.js';
import { StageGridSpanSchema } from '../enums/stageGridSpan.js';
import { STAGE_PROFILE_STATUS, StageProfileStatusSchema } from '../enums/stageProfileStatus.js';
import { SceneParameterValueMapSchema } from './sceneParams.js';
import { ScenePresetTierSchema, SceneStatusSchema } from './scenePreset.js';

// Khối cảnh đầu vào khi chủ sở hữu lưu hoặc công bố StageProfile (SPEC-007).
export const StageBlockInputSchema = z.object({
  sceneId: z.string().trim().min(1).max(64),
  gridSpan: StageGridSpanSchema,
  orderIndex: z.number().int().min(0).max(1000),
  targetUrl: z.string().max(4096).nullable().optional(),
});

export type StageBlockInput = z.infer<typeof StageBlockInputSchema>;

// DTO khối cảnh đã lưu thuộc StageProfile (SPEC-007).
export const StageBlockDtoSchema = z.object({
  id: z.string().min(1),
  sceneId: z.string().min(1),
  gridSpan: StageGridSpanSchema,
  orderIndex: z.number().int().min(0),
  targetUrl: z.string().nullable(),
  status: StageBlockStatusSchema,
  createdAt: z.string().min(1),
});

export type StageBlockDto = z.infer<typeof StageBlockDtoSchema>;

// DTO đầy đủ của thực thể StageProfile trả về cho chủ sở hữu (SPEC-007).
export const StageProfileDtoSchema = z.object({
  id: z.string().min(1),
  ownerId: z.string().min(1),
  handle: z.string().min(1),
  displayName: z.string().min(1),
  bio: z.string().nullable(),
  hideFooterBadge: z.boolean(),
  ogPosterR2Key: z.string().nullable(),
  ogPosterUrl: z.string().nullable(),
  status: StageProfileStatusSchema,
  viewCount: z.number().int().min(0),
  blocks: z.array(StageBlockDtoSchema),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export type StageProfileDto = z.infer<typeof StageProfileDtoSchema>;

// Dữ liệu yêu cầu khởi tạo/cập nhật StageProfile (handle & targetUrl kiểm tra nghiệp vụ ở tầng domain để trả mã 409/422).
export const UpsertStageProfileRequestSchema = z.object({
  handle: z.string().max(128),
  displayName: z.string().trim().min(1).max(60),
  bio: z.string().max(280).nullable().optional(),
  hideFooterBadge: z.boolean().optional(),
  targetStatus: z.enum([STAGE_PROFILE_STATUS.DRAFT, STAGE_PROFILE_STATUS.PUBLISHED]),
  blocks: z.array(StageBlockInputSchema).max(500),
});

export type UpsertStageProfileRequest = z.infer<typeof UpsertStageProfileRequestSchema>;

// Mục tóm tắt cảnh của chủ sở hữu kèm lượt remix cho màn hình /builder S4 (SPEC-015).
export const MyStageProfileSceneItemSchema = z.object({
  sceneId: z.string().min(1),
  title: z.string().min(1),
  presetId: z.string().min(1),
  status: SceneStatusSchema,
  remixCount: z.number().int().min(0),
  posterUrl: z.string().nullable(),
});

export type MyStageProfileSceneItem = z.infer<typeof MyStageProfileSceneItemSchema>;

// Phản hồi GET /api/v1/stage-profiles/me gồm hồ sơ, lượt xem tổng hợp và danh sách cảnh (SPEC-007, SPEC-015).
export const MyStageProfileResponseSchema = z.object({
  profile: StageProfileDtoSchema.nullable(),
  profileViews: z.number().int().min(0),
  scenes: z.array(MyStageProfileSceneItemSchema),
});

export type MyStageProfileResponse = z.infer<typeof MyStageProfileResponseSchema>;

// DTO khối cảnh công khai trên trang /stages/:handle (SPEC-008, BR-041 — không chứa PII).
export const PublicStageBlockDtoSchema = z.object({
  id: z.string().min(1),
  sceneId: z.string().min(1),
  title: z.string().min(1),
  presetId: z.string().min(1),
  presetSlug: z.string().min(1),
  presetTier: ScenePresetTierSchema,
  schemaVersion: z.number().int().min(1),
  parameters: SceneParameterValueMapSchema,
  allowRemix: z.boolean(),
  gridSpan: StageGridSpanSchema,
  orderIndex: z.number().int().min(0),
  targetUrl: z.string().nullable(),
  posterUrl: z.string().nullable(),
  posterWidth: z.number().int().positive().nullable(),
  posterHeight: z.number().int().positive().nullable(),
});

export type PublicStageBlockDto = z.infer<typeof PublicStageBlockDtoSchema>;

// Phản hồi GET /api/v1/stage-profiles/public/:handle (SPEC-008, BR-031, BR-041 — tuyệt đối không chứa ownerId/email).
export const PublicStageViewDtoSchema = z.object({
  handle: z.string().min(1),
  displayName: z.string().min(1),
  bio: z.string().nullable(),
  showFooterBadge: z.boolean(),
  ogPosterUrl: z.string().nullable(),
  blocks: z.array(PublicStageBlockDtoSchema),
});

export type PublicStageViewDto = z.infer<typeof PublicStageViewDtoSchema>;
