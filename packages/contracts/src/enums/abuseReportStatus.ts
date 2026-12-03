import { z } from 'zod';

// Vòng đời trạng thái của báo cáo vi phạm AbuseReport (02-business-rules.md §3.3).
export const ABUSE_REPORT_STATUS = {
  OPEN: 'open',
  ACTIONED_SUSPENDED: 'actioned_suspended',
  DISMISSED: 'dismissed',
} as const;

export type AbuseReportStatus = (typeof ABUSE_REPORT_STATUS)[keyof typeof ABUSE_REPORT_STATUS];

export const AbuseReportStatusSchema = z.enum([
  ABUSE_REPORT_STATUS.OPEN,
  ABUSE_REPORT_STATUS.ACTIONED_SUSPENDED,
  ABUSE_REPORT_STATUS.DISMISSED,
]);
