import { z } from 'zod';

// Lý do báo cáo vi phạm hợp lệ theo SPEC-013 và BR-046.
export const ABUSE_REPORT_REASON = {
  PHISHING: 'phishing',
  COPYRIGHT: 'copyright',
  ILLEGAL_CONTENT: 'illegal_content',
  IMPERSONATION: 'impersonation',
} as const;

export type AbuseReportReason = (typeof ABUSE_REPORT_REASON)[keyof typeof ABUSE_REPORT_REASON];

export const AbuseReportReasonSchema = z.enum([
  ABUSE_REPORT_REASON.PHISHING,
  ABUSE_REPORT_REASON.COPYRIGHT,
  ABUSE_REPORT_REASON.ILLEGAL_CONTENT,
  ABUSE_REPORT_REASON.IMPERSONATION,
]);
