import { z } from 'zod';
import { CORNER_SIGNATURE_MODE } from '../enums/cornerSignatureMode.js';
import { SCENE_STATUS } from '../enums/sceneStatus.js';
import { SceneParameterValueMapSchema } from './sceneParams.js';
import { ScenePresetTierSchema, SceneStatusSchema } from './scenePreset.js';

export const CornerSignatureModeSchema = z.enum([
  CORNER_SIGNATURE_MODE.PLATFORM_BADGE,
  CORNER_SIGNATURE_MODE.CUSTOM_HANDLE,
  CORNER_SIGNATURE_MODE.NONE,
]);

// Giới hạn dung lượng tối đa cho ảnh poster tĩnh ScenePoster: 5 MB (BR-007, BR-012).
export const MAX_SCENE_POSTER_BYTES = 5_242_880;

// DTO ảnh đại diện tĩnh ScenePoster phục vụ qua /media/* (SPEC-006, BR-008).
export const ScenePosterDtoSchema = z.object({
  url: z.string().min(1),
  r2Key: z.string().min(1),
  contentHash: z.string().min(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  updatedAt: z.string().min(1),
});

export type ScenePosterDto = z.infer<typeof ScenePosterDtoSchema>;

// DTO đầy đủ của thực thể Scene trả về từ API tạo và cập nhật (SPEC-006).
export const SceneDtoSchema = z.object({
  id: z.string().min(1),
  ownerId: z.string().min(1),
  presetId: z.string().min(1),
  schemaVersion: z.number().int().min(1),
  title: z.string().min(1).max(100),
  parameters: SceneParameterValueMapSchema,
  cornerSignatureMode: CornerSignatureModeSchema,
  customSignatureHandle: z.string().min(1).nullable(),
  allowRemix: z.boolean(),
  status: SceneStatusSchema,
  remixCount: z.number().int().nonnegative(),
  poster: ScenePosterDtoSchema.nullable(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export type SceneDto = z.infer<typeof SceneDtoSchema>;

// Dữ liệu đầu vào khởi tạo Scene mới qua POST /api/v1/scenes (SPEC-006).
export const CreateSceneBodySchema = z.object({
  presetId: z.string().min(1).max(128),
  title: z.string().trim().min(1).max(100),
  parameters: SceneParameterValueMapSchema,
});

export type CreateSceneBodyDto = z.infer<typeof CreateSceneBodySchema>;

// Trạng thái đích hợp lệ khi người sở hữu cập nhật Scene qua PATCH /api/v1/scenes/{sceneId}.
export const UpdateSceneTargetStatusSchema = z.enum([SCENE_STATUS.DRAFT, SCENE_STATUS.PUBLISHED]);

export type UpdateSceneTargetStatus = z.infer<typeof UpdateSceneTargetStatusSchema>;

// Thân JSON tùy chọn cho PATCH /api/v1/scenes/{sceneId} (hỗ trợ song song multipart/form-data).
export const UpdateSceneJsonBodySchema = z.object({
  title: z.string().trim().min(1).max(100).optional(),
  parameters: SceneParameterValueMapSchema.optional(),
  targetStatus: UpdateSceneTargetStatusSchema.optional(),
  posterBase64: z.string().min(1).optional(),
});

export type UpdateSceneJsonBodyDto = z.infer<typeof UpdateSceneJsonBodySchema>;

// Bản nháp Scene sinh ra sau khi nhân bản một cảnh công khai đã lọc dữ liệu riêng tư (SPEC-009, BR-034, BR-035).
export const RemixedSceneDraftDtoSchema = z.object({
  id: z.string().min(1).nullable(),
  presetId: z.string().min(1),
  presetSlug: z.string().min(1),
  presetTier: ScenePresetTierSchema,
  schemaVersion: z.number().int().min(1),
  title: z.string().min(1).max(100),
  parameters: SceneParameterValueMapSchema,
  status: z.literal(SCENE_STATUS.DRAFT),
});

export type RemixedSceneDraftDto = z.infer<typeof RemixedSceneDraftDtoSchema>;

// Phản hồi API POST /api/v1/scenes/{sceneId}/remix kèm cờ yêu cầu gói Pro khi lưu (SPEC-009, TC-027..TC-029).
export const RemixPublicSceneResponseSchema = z.object({
  remixedSceneDraft: RemixedSceneDraftDtoSchema,
  requiresProToSave: z.boolean(),
});

export type RemixPublicSceneResponse = z.infer<typeof RemixPublicSceneResponseSchema>;
