import { z } from 'zod';
import { SCENE_PRESET_STATUS } from '../enums/presetStatus.js';
import { SCENE_PRESET_TIER } from '../enums/presetTier.js';
import { SCENE_STATUS } from '../enums/sceneStatus.js';
import { ParameterGroupsSchema } from './sceneParams.js';

export const SceneStatusSchema = z.enum([
  SCENE_STATUS.DRAFT,
  SCENE_STATUS.PUBLISHED,
  SCENE_STATUS.ARCHIVED_BY_DOWNGRADE,
  SCENE_STATUS.SUSPENDED,
]);

export const ScenePresetStatusSchema = z.enum([
  SCENE_PRESET_STATUS.DRAFT,
  SCENE_PRESET_STATUS.ACTIVE,
  SCENE_PRESET_STATUS.DEPRECATED,
]);

export const ScenePresetTierSchema = z.enum([SCENE_PRESET_TIER.FREE, SCENE_PRESET_TIER.PRO]);

// Bộ tọa độ 3 chiều hữu hạn dùng cho góc máy và tư thế khung hình chuẩn.
export const Vec3TupleSchema = z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]);
export type Vec3Tuple = z.infer<typeof Vec3TupleSchema>;

// Khung hình chuẩn HeroKeyframe bắt buộc trên mọi ScenePreset để chụp tĩnh sắc nét (BR-005).
export const HeroKeyframeSchema = z.object({
  cameraPosition: Vec3TupleSchema,
  cameraTarget: Vec3TupleSchema,
  fovDeg: z.number().finite().min(10).max(120),
  presetPose: z.record(z.string(), z.number().finite()).optional(),
});

export type HeroKeyframe = z.infer<typeof HeroKeyframeSchema>;

// Lược đồ đầy đủ thực thể ScenePreset khớp bảng scene_presets, ràng buộc BR-004 và BR-049.
export const ScenePresetSchema = z
  .object({
    id: z.string().min(1),
    slug: z
      .string()
      .min(1)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug mẫu cảnh phải theo chuẩn kebab-case chữ thường.'),
    nameEn: z.string().min(1),
    nameVi: z.string().min(1),
    category: z.string().min(1),
    tier: ScenePresetTierSchema,
    status: ScenePresetStatusSchema,
    licenseVerified: z.boolean(),
    licenseSource: z.string().min(1),
    schemaVersion: z.number().int().min(1),
    parameterGroups: ParameterGroupsSchema,
    heroKeyframe: HeroKeyframeSchema,
    thumbnailUrl: z.string().min(1).nullable().optional(),
    createdAt: z.string().min(1),
  })
  .refine((preset) => preset.status !== SCENE_PRESET_STATUS.ACTIVE || preset.licenseVerified, {
    message: 'Không được kích hoạt ScenePreset khi chưa xác thực bản quyền thương mại (BR-004).',
    path: ['licenseVerified'],
  });

export type ScenePreset = z.infer<typeof ScenePresetSchema>;

// DTO tóm tắt mẫu cảnh trả về từ danh sách kho mẫu công khai (SPEC-001).
export const ScenePresetSummarySchema = z.object({
  id: z.string().min(1),
  slug: z.string().min(1),
  name: z.string().min(1),
  category: z.string().min(1),
  tier: ScenePresetTierSchema,
  status: ScenePresetStatusSchema,
  schemaVersion: z.number().int().min(1),
  thumbnailUrl: z.string().min(1).nullable(),
  parameterGroups: ParameterGroupsSchema,
  heroKeyframe: HeroKeyframeSchema,
});

export type ScenePresetSummaryDto = z.infer<typeof ScenePresetSummarySchema>;

export const ListScenePresetsQuerySchema = z.object({
  tier: ScenePresetTierSchema.optional(),
  status: ScenePresetStatusSchema.optional(),
  category: z.string().min(1).optional(),
});

export type ListScenePresetsQueryDto = z.infer<typeof ListScenePresetsQuerySchema>;

export const ListScenePresetsResponseSchema = z.object({
  presets: z.array(ScenePresetSummarySchema),
});

export type ListScenePresetsResponseDto = z.infer<typeof ListScenePresetsResponseSchema>;
