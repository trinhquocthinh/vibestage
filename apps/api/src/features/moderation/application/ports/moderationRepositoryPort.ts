import type {
  AbuseReportDto,
  AbuseReportReason,
  AbuseReportStatus,
  AbuseReportTargetType,
} from '@vibestage/contracts';

export interface ConsumeAbuseRateLimitInput {
  readonly bucketKey: string;
  readonly windowStartEpoch: number;
  readonly maxHitsPerWindow: number;
}

export interface PublishedAbuseTarget {
  readonly targetType: AbuseReportTargetType;
  readonly targetId: string;
}

export interface CreateAbuseReportRecordInput {
  readonly id: string;
  readonly targetType: AbuseReportTargetType;
  readonly targetId: string;
  readonly reason: AbuseReportReason;
  readonly details: string | null;
  readonly reporterFingerprintHash: string;
  readonly createdAt: string;
}

export interface AdminAbuseReportRecord extends AbuseReportDto {
  readonly targetLabel: string | null;
  readonly targetStatus: string | null;
  readonly targetOwnerId: string | null;
  readonly targetOwnerAccountStatus: string | null;
}

export interface ResolveAbuseReportAtomicInput {
  readonly reportId: string;
  readonly nextStatus: 'actioned_suspended' | 'dismissed';
  readonly resolutionNote: string;
  readonly resolvedByAdminEmail: string;
  readonly resolvedAt: string;
  readonly shouldSuspendTarget: boolean;
  readonly targetType: AbuseReportTargetType;
  readonly targetId: string;
  readonly auditLogId: string;
  readonly auditAction: 'abuse_report_suspend' | 'abuse_report_dismiss';
}

// Port lưu trữ cho tính năng kiểm duyệt báo cáo vi phạm & khóa tài nguyên (SPEC-013, SPEC-019).
export interface ModerationRepositoryPort {
  consumeAbuseRateLimit(input: ConsumeAbuseRateLimitInput): Promise<boolean>;
  findPublishedTarget(
    targetType: AbuseReportTargetType,
    targetIdOrHandle: string,
  ): Promise<PublishedAbuseTarget | null>;
  createAbuseReport(input: CreateAbuseReportRecordInput): Promise<AbuseReportDto>;
  listAdminAbuseReports(status: AbuseReportStatus): Promise<readonly AdminAbuseReportRecord[]>;
  findAbuseReportById(reportId: string): Promise<AbuseReportDto | null>;
  resolveAbuseReportAtomically(input: ResolveAbuseReportAtomicInput): Promise<AbuseReportDto | null>;
}
