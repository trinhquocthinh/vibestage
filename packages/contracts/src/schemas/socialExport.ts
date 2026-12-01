import { z } from 'zod';
import { SOCIAL_ASPECT_RATIO } from '../enums/socialAspectRatio.js';
import { SOCIAL_EXPORT_SCALE } from '../enums/socialExportScale.js';
import { CornerSignatureModeSchema } from './scene.js';
import { SceneParameterValueMapSchema } from './sceneParams.js';

export const SocialAspectRatioSchema = z.enum([
  SOCIAL_ASPECT_RATIO.SQUARE,
  SOCIAL_ASPECT_RATIO.PORTRAIT,
  SOCIAL_ASPECT_RATIO.LANDSCAPE,
]);

export const SocialExportScaleSchema = z.enum([
  SOCIAL_EXPORT_SCALE.ONE_X,
  SOCIAL_EXPORT_SCALE.TWO_X,
  SOCIAL_EXPORT_SCALE.FOUR_X,
]);

export const SocialExportSlideInputSchema = z.object({
  headline: z.string().max(160).optional(),
  roleTag: z.string().max(120).optional(),
  body: z.string().max(500).optional(),
});

export type SocialExportSlideInputDto = z.infer<typeof SocialExportSlideInputSchema>;

// Chấp nhận chuỗi customHandle bất kỳ ở tầng giao thức để miền nghiệp vụ trả đúng 422 ERR_INVALID_SIGNATURE_HANDLE (TC-016), kèm trần thô 512 ký tự.
export const SocialExportSignatureInputSchema = z.object({
  mode: CornerSignatureModeSchema.optional(),
  customHandle: z.string().max(512).optional(),
});

export type SocialExportSignatureInputDto = z.infer<typeof SocialExportSignatureInputSchema>;

// Chấp nhận slideCount/slides vượt trần nghiệp vụ ở Zod để domain trả đúng 422 ERR_CAROUSEL_SLIDE_LIMIT (TC-015), nhưng khóa trần thô chống DoS.
export const AuthorizeSocialExportBodySchema = z.object({
  presetId: z.string().min(1).max(128),
  aspectRatio: SocialAspectRatioSchema.optional(),
  scale: SocialExportScaleSchema.optional(),
  slideCount: z.number().int().max(1000).optional(),
  slides: z.array(SocialExportSlideInputSchema).max(100).optional(),
  baseParameters: SceneParameterValueMapSchema.optional(),
  signature: SocialExportSignatureInputSchema.optional(),
});

export type AuthorizeSocialExportBodyDto = z.infer<typeof AuthorizeSocialExportBodySchema>;

export const EffectiveCornerSignatureSchema = z.object({
  mode: CornerSignatureModeSchema,
  customHandle: z.string().nullable(),
});

export type EffectiveCornerSignatureDto = z.infer<typeof EffectiveCornerSignatureSchema>;

export const SocialExportResolutionSchema = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});

export type SocialExportResolutionDto = z.infer<typeof SocialExportResolutionSchema>;

// Phản hồi cấp quyền xuất SocialExport kèm token ký HMAC ngắn hạn TTL 5 phút (SPEC-005).
export const AuthorizeSocialExportResponseSchema = z.object({
  exportToken: z.string().min(1),
  expiresAt: z.string().min(1),
  effectiveSignature: EffectiveCornerSignatureSchema,
  resolutionPx: SocialExportResolutionSchema,
  remainingDailyQuota: z.number().int().nonnegative(),
});

export type AuthorizeSocialExportResponseDto = z.infer<typeof AuthorizeSocialExportResponseSchema>;

export const CommitSocialExportBodySchema = z.object({
  exportToken: z.string().min(1).max(2048),
});

export type CommitSocialExportBodyDto = z.infer<typeof CommitSocialExportBodySchema>;

// Phản hồi chốt hạn mức nguyên tử sau khi kết xuất ảnh phía trình duyệt (BR-025).
export const CommitSocialExportResponseSchema = z.object({
  committed: z.literal(true),
  idempotentReplay: z.boolean(),
  remainingDailyQuota: z.number().int().nonnegative(),
});

export type CommitSocialExportResponseDto = z.infer<typeof CommitSocialExportResponseSchema>;
