import { z } from 'zod';
import { SUBSCRIPTION_PLAN } from '../enums/subscriptionPlan.js';

// Hợp đồng API quản trị mở rộng: QuotaPolicy, khóa tài khoản, thu hồi handle, audit log & phễu tuần (SPEC-019, SPEC-017).
export const QuotaPolicyPlanSchema = z.enum([
  SUBSCRIPTION_PLAN.GUEST,
  SUBSCRIPTION_PLAN.FREE,
  SUBSCRIPTION_PLAN.PRO,
]);

export type QuotaPolicyPlan = z.infer<typeof QuotaPolicyPlanSchema>;

export const QuotaPolicySnapshotSchema = z.object({
  plan: QuotaPolicyPlanSchema,
  maxDailySocialExports: z.number().int().nonnegative(),
  maxActiveStageBlocks: z.number().int().nonnegative(),
  maxCarouselSlides: z.number().int().min(1).max(10),
  maxUploadBytes: z.number().int().nonnegative(),
  maxDailyExportsPerNetwork: z.number().int().nonnegative(),
  updatedAt: z.string(),
});

export type QuotaPolicySnapshotDto = z.infer<typeof QuotaPolicySnapshotSchema>;

export const AdminQuotaPolicyListResponseSchema = z.object({
  items: z.array(QuotaPolicySnapshotSchema),
});

export type AdminQuotaPolicyListResponseDto = z.infer<typeof AdminQuotaPolicyListResponseSchema>;

export const UpdateQuotaPolicyBodySchema = z
  .object({
    maxDailySocialExports: z.number().int().min(0).max(10_000).optional(),
    maxActiveStageBlocks: z.number().int().min(0).max(100).optional(),
    maxCarouselSlides: z.number().int().min(1).max(10).optional(),
    maxUploadBytes: z.number().int().min(0).max(52_428_800).optional(),
    maxDailyExportsPerNetwork: z.number().int().min(0).max(100_000).optional(),
    note: z.string().trim().max(500).optional(),
  })
  .refine(
    (body) =>
      body.maxDailySocialExports !== undefined ||
      body.maxActiveStageBlocks !== undefined ||
      body.maxCarouselSlides !== undefined ||
      body.maxUploadBytes !== undefined ||
      body.maxDailyExportsPerNetwork !== undefined,
    { message: 'At least one quota threshold field must be provided.' },
  );

export type UpdateQuotaPolicyBodyDto = z.infer<typeof UpdateQuotaPolicyBodySchema>;

export const AdminReasonBodySchema = z.object({
  reason: z.string().trim().min(1).max(500),
});

export type AdminReasonBodyDto = z.infer<typeof AdminReasonBodySchema>;

export const SuspendAccountResponseSchema = z.object({
  suspended: z.literal(true),
  userId: z.string(),
  blockedIdentityCount: z.number().int().nonnegative(),
});

export type SuspendAccountResponseDto = z.infer<typeof SuspendAccountResponseSchema>;

export const RevokeHandleResponseSchema = z.object({
  revoked: z.literal(true),
  profileId: z.string(),
  revokedHandle: z.string(),
  temporaryHandle: z.string(),
});

export type RevokeHandleResponseDto = z.infer<typeof RevokeHandleResponseSchema>;

export const AdminAuditLogItemSchema = z.object({
  id: z.string(),
  adminEmail: z.string(),
  action: z.string(),
  targetType: z.string(),
  targetId: z.string(),
  note: z.string().nullable(),
  createdAt: z.string(),
});

export type AdminAuditLogItemDto = z.infer<typeof AdminAuditLogItemSchema>;

export const AdminAuditLogListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
});

export type AdminAuditLogListQueryDto = z.infer<typeof AdminAuditLogListQuerySchema>;

export const AdminAuditLogListResponseSchema = z.object({
  items: z.array(AdminAuditLogItemSchema),
});

export type AdminAuditLogListResponseDto = z.infer<typeof AdminAuditLogListResponseSchema>;

export const WeeklyFunnelPointSchema = z.object({
  weekStartUtc: z.string(),
  openedSessions: z.number().int().nonnegative(),
  activated60sSessions: z.number().int().nonnegative(),
  activationRate60s: z.number().min(0).max(1),
  totalSignups: z.number().int().nonnegative(),
  viralSignups: z.number().int().nonnegative(),
  viralSignupRate: z.number().min(0).max(1),
  signupSources: z.record(z.string(), z.number().int().nonnegative()),
  proIntentCount: z.number().int().nonnegative(),
});

export type WeeklyFunnelPointDto = z.infer<typeof WeeklyFunnelPointSchema>;

export const AdminWeeklyMetricsQuerySchema = z.object({
  weeks: z.coerce.number().int().min(1).max(52).optional().default(8),
});

export type AdminWeeklyMetricsQueryDto = z.infer<typeof AdminWeeklyMetricsQuerySchema>;

export const AdminWeeklyMetricsResponseSchema = z.object({
  weeks: z.array(WeeklyFunnelPointSchema),
  totalEvents: z.number().int().nonnegative(),
});

export type AdminWeeklyMetricsResponseDto = z.infer<typeof AdminWeeklyMetricsResponseSchema>;
