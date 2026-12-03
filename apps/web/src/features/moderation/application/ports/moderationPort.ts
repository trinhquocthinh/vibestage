// Kiểu dữ liệu & Port 0-Zod cho tính năng kiểm duyệt báo cáo vi phạm S5/S9 (SPEC-013, SPEC-019).
export type ModerationTargetType = 'stage_profile' | 'scene';
export type ModerationReason = 'phishing' | 'copyright' | 'illegal_content' | 'impersonation';
export type ModerationReportStatus = 'open' | 'actioned_suspended' | 'dismissed';
export type ModerationDecision = 'suspend' | 'dismiss';

export interface AbuseReportView {
  readonly id: string;
  readonly targetType: ModerationTargetType;
  readonly targetId: string;
  readonly reason: ModerationReason;
  readonly details: string | null;
  readonly status: ModerationReportStatus;
  readonly resolutionNote: string | null;
  readonly resolvedByAdminEmail: string | null;
  readonly createdAt: string;
  readonly resolvedAt: string | null;
}

export interface AdminAbuseReportView extends AbuseReportView {
  readonly targetLabel: string | null;
  readonly targetStatus: string | null;
  readonly targetOwnerId: string | null;
  readonly targetOwnerAccountStatus: string | null;
  readonly slaDeadlineAt: string;
}

interface SubmitAbuseReportRequest {
  readonly targetType: ModerationTargetType;
  readonly targetId: string;
  readonly reason: ModerationReason;
  readonly details?: string;
}

interface ResolveAdminReportRequest {
  readonly decision: ModerationDecision;
  readonly resolutionNote: string;
}

export class ModerationApiError extends Error {
  readonly code: string;
  readonly httpStatus: number;

  constructor(code: string, httpStatus: number, message: string) {
    super(message);
    this.name = 'ModerationApiError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export interface ModerationApiPort {
  submitReport(input: SubmitAbuseReportRequest): Promise<AbuseReportView>;
  listAdminReports(status: ModerationReportStatus): Promise<readonly AdminAbuseReportView[]>;
  resolveAdminReport(reportId: string, input: ResolveAdminReportRequest): Promise<AbuseReportView>;
}
