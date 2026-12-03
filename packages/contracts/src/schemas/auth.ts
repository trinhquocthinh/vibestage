import { z } from 'zod';
import { ERROR_CODE } from '../enums/errorCode.js';
import { SUBSCRIPTION_PLAN } from '../enums/subscriptionPlan.js';
import { SceneDtoSchema } from './scene.js';

// Danh mục nhà cung cấp OAuth 2.0 PKCE được hỗ trợ cho thành viên (05-tech-spec §5.1).
export const OAUTH_PROVIDER = {
  GITHUB: 'github',
  GOOGLE: 'google',
} as const;

export type OAuthProvider = (typeof OAUTH_PROVIDER)[keyof typeof OAUTH_PROVIDER];

export const OAuthProviderSchema = z.enum([OAUTH_PROVIDER.GITHUB, OAUTH_PROVIDER.GOOGLE]);

export const OAuthProviderParamSchema = z.object({
  provider: OAuthProviderSchema,
});

export const StartOAuthLoginBodySchema = z.object({
  redirectAfterLogin: z.string().max(256).optional(),
});

export type StartOAuthLoginBodyDto = z.infer<typeof StartOAuthLoginBodySchema>;

export const StartOAuthLoginResponseSchema = z.object({
  authorizeUrl: z.string().url(),
});

export type StartOAuthLoginResponseDto = z.infer<typeof StartOAuthLoginResponseSchema>;

export const UserProfileDtoSchema = z.object({
  id: z.string().min(1),
  email: z.string().email(),
  displayName: z.string().min(1),
  avatarUrl: z.string().nullable(),
  subscriptionPlan: z.enum([SUBSCRIPTION_PLAN.FREE, SUBSCRIPTION_PLAN.PRO]),
  preferredLocale: z.enum(['en', 'vi']),
  createdAt: z.string().min(1),
});

export type UserProfileDto = z.infer<typeof UserProfileDtoSchema>;

// Giữ parameters là record tự do tại Zod để tham số sai miền đi vào use case trả 422 ERR_INVALID_SCENE_PARAMETER.
export const TransientSceneDraftSchema = z.object({
  presetId: z.string().min(1).max(128),
  schemaVersion: z.number().int().min(1).optional(),
  title: z.string().trim().min(1).max(100).optional(),
  parameters: z.record(z.string(), z.unknown()).refine((obj) => Object.keys(obj).length <= 64),
});

export type TransientSceneDraftDto = z.infer<typeof TransientSceneDraftSchema>;

// Dùng z.boolean() thay vì literal(true) để acceptedTerms: false trả đúng 422 ERR_TERMS_NOT_ACCEPTED (TC-007).
export const CompleteRegistrationBodySchema = z.object({
  acceptedTerms: z.boolean(),
  transientDraft: TransientSceneDraftSchema.optional(),
});

export type CompleteRegistrationBodyDto = z.infer<typeof CompleteRegistrationBodySchema>;

export const CompleteRegistrationResponseSchema = z.object({
  user: UserProfileDtoSchema,
  promotedScene: SceneDtoSchema.nullable(),
  draftPromotionWarning: z.literal(ERROR_CODE.ERR_PRO_PLAN_REQUIRED).optional(),
});

export type CompleteRegistrationResponseDto = z.infer<typeof CompleteRegistrationResponseSchema>;

export const PendingRegistrationSummarySchema = z.object({
  provider: OAuthProviderSchema,
  email: z.string().email(),
  displayName: z.string().min(1),
  avatarUrl: z.string().nullable(),
  redirectAfterLogin: z.string().min(1),
});

export type PendingRegistrationSummaryDto = z.infer<typeof PendingRegistrationSummarySchema>;

export const AuthSessionResponseSchema = z.object({
  authenticated: z.boolean(),
  user: UserProfileDtoSchema.nullable(),
  pendingRegistration: PendingRegistrationSummarySchema.nullable(),
  proIntentRecorded: z.boolean().optional(),
});

export type AuthSessionResponseDto = z.infer<typeof AuthSessionResponseSchema>;
