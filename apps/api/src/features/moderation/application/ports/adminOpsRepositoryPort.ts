import type { AdminAuditLogItemDto, QuotaPolicyPlan, QuotaPolicySnapshotDto } from '@vibestage/contracts';
import type { WeeklyFunnelEventRecord, WeeklyFunnelSignupRecord } from '../../domain/adminOpsPolicy.js';

interface UserOAuthIdentityRecord {
  readonly provider: string;
  readonly providerSubject: string;
}

export interface SuspendableUserRecord {
  readonly id: string;
  readonly accountStatus: string;
  readonly identities: readonly UserOAuthIdentityRecord[];
}

export interface RevocableStageProfileRecord {
  readonly id: string;
  readonly handle: string;
  readonly status: string;
}

export interface UpdateQuotaPolicyWithAuditInput {
  readonly updatedPolicy: QuotaPolicySnapshotDto;
  readonly auditLogId: string;
  readonly adminEmail: string;
  readonly auditNote: string | null;
}

export interface SuspendUserAccountAtomicInput {
  readonly userId: string;
  readonly reason: string;
  readonly adminEmail: string;
  readonly auditLogId: string;
  readonly nowIso: string;
  readonly blockedIdentities: ReadonlyArray<{
    readonly provider: string;
    readonly providerSubjectHash: string;
  }>;
}

export interface RevokeStageHandleAtomicInput {
  readonly profileId: string;
  readonly originalHandle: string;
  readonly temporaryHandle: string;
  readonly reason: string;
  readonly adminEmail: string;
  readonly auditLogId: string;
  readonly nowIso: string;
}

export interface RevokeStageHandleAtomicResult {
  readonly applied: boolean;
  readonly temporaryHandle: string;
}

// Port lưu trữ cho các lệnh vận hành mở rộng của Admin S9: QuotaPolicy, khóa user, thu hồi handle & audit log.
export interface AdminOpsRepositoryPort {
  listQuotaPolicies(): Promise<readonly QuotaPolicySnapshotDto[]>;
  findQuotaPolicyByPlan(plan: QuotaPolicyPlan): Promise<QuotaPolicySnapshotDto | null>;
  updateQuotaPolicyWithAudit(input: UpdateQuotaPolicyWithAuditInput): Promise<QuotaPolicySnapshotDto>;
  findUserWithIdentities(userId: string): Promise<SuspendableUserRecord | null>;
  suspendUserAccountAtomically(input: SuspendUserAccountAtomicInput): Promise<void>;
  findStageProfileForRevoke(profileId: string): Promise<RevocableStageProfileRecord | null>;
  isStageHandleTaken(handle: string): Promise<boolean>;
  revokeStageHandleAtomically(input: RevokeStageHandleAtomicInput): Promise<RevokeStageHandleAtomicResult>;
  listAdminAuditLogs(limit: number): Promise<readonly AdminAuditLogItemDto[]>;
}

// Port truy vấn dữ liệu thô để tổng hợp phễu sản phẩm theo tuần UTC (SPEC-017, SPEC-019).
export interface WeeklyMetricsRepositoryPort {
  listEventsSince(sinceIso: string): Promise<readonly WeeklyFunnelEventRecord[]>;
  listSignupsSince(sinceIso: string): Promise<readonly WeeklyFunnelSignupRecord[]>;
}
