import { z } from 'zod';

// Quyết định xử lý báo cáo vi phạm của Admin tại màn hình kiểm duyệt S9 (SPEC-013, SPEC-019).
export const ABUSE_REPORT_DECISION = {
  SUSPEND: 'suspend',
  DISMISS: 'dismiss',
} as const;

export type AbuseReportDecision = (typeof ABUSE_REPORT_DECISION)[keyof typeof ABUSE_REPORT_DECISION];

export const AbuseReportDecisionSchema = z.enum([
  ABUSE_REPORT_DECISION.SUSPEND,
  ABUSE_REPORT_DECISION.DISMISS,
]);
