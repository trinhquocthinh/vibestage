import { z } from 'zod';
import { AbuseReportDecisionSchema } from '../enums/abuseReportDecision.js';
import { AbuseReportReasonSchema } from '../enums/abuseReportReason.js';
import { ABUSE_REPORT_STATUS, AbuseReportStatusSchema } from '../enums/abuseReportStatus.js';
import { AbuseReportTargetTypeSchema } from '../enums/abuseReportTargetType.js';

// Hợp đồng API báo cáo vi phạm công khai & hàng đợi kiểm duyệt Admin (SPEC-013, SPEC-019, BR-046, BR-047).
export const CreateAbuseReportBodySchema = z.object({
  targetType: AbuseReportTargetTypeSchema,
  targetId: z.string().trim().min(1).max(128),
  reason: AbuseReportReasonSchema,
  details: z.string().trim().max(500).optional(),
});

export type CreateAbuseReportBodyDto = z.infer<typeof CreateAbuseReportBodySchema>;

export const ResolveAbuseReportBodySchema = z.object({
  decision: AbuseReportDecisionSchema,
  resolutionNote: z.string().trim().min(1).max(500),
});

export type ResolveAbuseReportBodyDto = z.infer<typeof ResolveAbuseReportBodySchema>;

// Không bao giờ trả reporterFingerprintHash ra response để bảo vệ quyền riêng tư người báo cáo.
export const AbuseReportDtoSchema = z.object({
  id: z.string(),
  targetType: AbuseReportTargetTypeSchema,
  targetId: z.string(),
  reason: AbuseReportReasonSchema,
  details: z.string().nullable(),
  status: AbuseReportStatusSchema,
  resolutionNote: z.string().nullable(),
  resolvedByAdminEmail: z.string().nullable(),
  createdAt: z.string(),
  resolvedAt: z.string().nullable(),
});

export type AbuseReportDto = z.infer<typeof AbuseReportDtoSchema>;

export const AdminAbuseReportItemSchema = AbuseReportDtoSchema.extend({
  targetLabel: z.string().nullable(),
  targetStatus: z.string().nullable(),
  targetOwnerId: z.string().nullable(),
  targetOwnerAccountStatus: z.string().nullable(),
  slaDeadlineAt: z.string(),
});

export type AdminAbuseReportItemDto = z.infer<typeof AdminAbuseReportItemSchema>;

export const AdminAbuseReportListQuerySchema = z.object({
  status: AbuseReportStatusSchema.optional().default(ABUSE_REPORT_STATUS.OPEN),
});

export type AdminAbuseReportListQueryDto = z.infer<typeof AdminAbuseReportListQuerySchema>;

export const AdminAbuseReportListResponseSchema = z.object({
  items: z.array(AdminAbuseReportItemSchema),
});

export type AdminAbuseReportListResponseDto = z.infer<typeof AdminAbuseReportListResponseSchema>;
