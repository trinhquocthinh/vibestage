import type { QuotaPlan, QuotaPolicySnapshot } from '../../domain/adminOpsViewPolicy.js';

export type QuotaPolicyView = QuotaPolicySnapshot;

export interface UpdateQuotaPolicyPatch {
  readonly maxDailySocialExports?: number;
  readonly maxActiveStageBlocks?: number;
  readonly maxCarouselSlides?: number;
  readonly maxUploadBytes?: number;
  readonly maxDailyExportsPerNetwork?: number;
  readonly note?: string;
}

export interface SuspendAccountResultView {
  readonly suspended: boolean;
  readonly userId: string;
  readonly blockedIdentityCount: number;
}

export interface RevokeHandleResultView {
  readonly revoked: boolean;
  readonly profileId: string;
  readonly revokedHandle: string;
  readonly temporaryHandle: string;
}

export interface WeeklyFunnelPointView {
  readonly weekStartUtc: string;
  readonly openedSessions: number;
  readonly activated60sSessions: number;
  readonly activationRate60s: number;
  readonly totalSignups: number;
  readonly viralSignups: number;
  readonly viralSignupRate: number;
  readonly signupSources: Readonly<Record<string, number>>;
  readonly proIntentCount: number;
}

export interface WeeklyMetricsView {
  readonly totalEvents: number;
  readonly weeks: readonly WeeklyFunnelPointView[];
}

export interface AdminAuditLogView {
  readonly id: string;
  readonly adminEmail: string;
  readonly action: string;
  readonly targetType: string;
  readonly targetId: string;
  readonly note: string | null;
  readonly createdAt: string;
}

// Port HTTP 0-Zod cho các thao tác quản trị mở rộng S9 (Quota Policies, Suspend Account, Revoke Handle, Weekly Funnel, Audit Log).
export interface AdminOpsApiPort {
  listQuotaPolicies(): Promise<readonly QuotaPolicyView[]>;
  updateQuotaPolicy(plan: QuotaPlan, patch: UpdateQuotaPolicyPatch): Promise<QuotaPolicyView>;
  suspendUserAccount(userId: string, reason: string): Promise<SuspendAccountResultView>;
  revokeStageHandle(profileId: string, reason: string): Promise<RevokeHandleResultView>;
  getWeeklyMetrics(weeks?: number): Promise<WeeklyMetricsView>;
  listAuditLogs(limit?: number): Promise<readonly AdminAuditLogView[]>;
}
