import { describe, expect, it, vi } from 'vitest';
import {
  executeRevokeReportHandle,
  executeSuspendReportAccount,
  loadAdminAuditLogs,
  loadAdminQuotaPolicies,
  loadAdminWeeklyMetrics,
  saveAdminQuotaPolicy,
} from './orchestrateAdminOps.js';
import type { AdminOpsApiPort, QuotaPolicyView, WeeklyMetricsView } from './ports/adminOpsPort.js';
import { ModerationApiError } from './ports/moderationPort.js';

const FREE_POLICY: QuotaPolicyView = {
  plan: 'free',
  maxDailySocialExports: 5,
  maxActiveStageBlocks: 3,
  maxCarouselSlides: 10,
  maxUploadBytes: 5_242_880,
  maxDailyExportsPerNetwork: 15,
  updatedAt: '2026-12-03T08:00:00.000Z',
};

const SAMPLE_METRICS: WeeklyMetricsView = {
  totalEvents: 12,
  weeks: [
    {
      weekStartUtc: '2026-11-30T00:00:00.000Z',
      openedSessions: 10,
      activated60sSessions: 4,
      activationRate60s: 0.4,
      totalSignups: 6,
      viralSignups: 3,
      viralSignupRate: 0.5,
      signupSources: { direct: 3, remix: 3 },
      proIntentCount: 2,
    },
  ],
};

function createMockOpsPort(): AdminOpsApiPort {
  return {
    listQuotaPolicies: vi.fn<AdminOpsApiPort['listQuotaPolicies']>(async () => [FREE_POLICY]),
    updateQuotaPolicy: vi.fn<AdminOpsApiPort['updateQuotaPolicy']>(async (plan, patch) => ({
      ...FREE_POLICY,
      plan,
      maxDailySocialExports: patch.maxDailySocialExports ?? FREE_POLICY.maxDailySocialExports,
      updatedAt: '2026-12-03T12:10:00.000Z',
    })),
    suspendUserAccount: vi.fn<AdminOpsApiPort['suspendUserAccount']>(async (userId) => ({
      suspended: true,
      userId,
      blockedIdentityCount: 1,
    })),
    revokeStageHandle: vi.fn<AdminOpsApiPort['revokeStageHandle']>(async (profileId) => ({
      revoked: true,
      profileId,
      revokedHandle: 'brand-clone',
      temporaryHandle: 'revoked-ab12cd34',
    })),
    getWeeklyMetrics: vi.fn<AdminOpsApiPort['getWeeklyMetrics']>(async () => SAMPLE_METRICS),
    listAuditLogs: vi.fn<AdminOpsApiPort['listAuditLogs']>(async () => [
      {
        id: 'aud_1',
        adminEmail: 'admin@vibestage.test',
        action: 'quota_policy_update',
        targetType: 'quota_policy',
        targetId: 'free',
        note: 'Tighten free tier',
        createdAt: '2026-12-03T12:10:00.000Z',
      },
    ]),
  };
}

describe('orchestrateAdminOps (E5-S1-T3b, S9 Admin Ops)', () => {
  it('tải Quota Policies, Weekly Funnel, Audit Logs và chuyển tiếp lỗi 401/403 tập trung', async () => {
    const port = createMockOpsPort();
    expect((await loadAdminQuotaPolicies(port, 'en')).state.status).toBe('ready');
    expect((await loadAdminWeeklyMetrics(port, 'en')).state.status).toBe('ready');
    expect((await loadAdminAuditLogs(port, 'en')).state.status).toBe('ready');

    vi.mocked(port.listQuotaPolicies).mockRejectedValueOnce(
      new ModerationApiError('ERR_FORBIDDEN_ADMIN_ONLY', 403, 'Forbidden'),
    );
    expect(await loadAdminQuotaPolicies(port, 'en')).toMatchObject({
      forbiddenCode: 'ERR_FORBIDDEN_ADMIN_ONLY',
    });

    vi.mocked(port.getWeeklyMetrics).mockRejectedValueOnce(
      new ModerationApiError('ERR_ACCESS_JWT_INVALID', 401, 'Expired'),
    );
    expect(await loadAdminWeeklyMetrics(port, 'en')).toMatchObject({
      forbiddenCode: 'ERR_ACCESS_JWT_INVALID',
    });

    vi.mocked(port.listAuditLogs).mockRejectedValueOnce(new Error('Network down'));
    expect((await loadAdminAuditLogs(port, 'en')).state.status).toBe('error');
  });

  it('saveAdminQuotaPolicy kiểm hợp lệ và gửi sparse patch thành công', async () => {
    const port = createMockOpsPort();
    const invalid = await saveAdminQuotaPolicy(
      'free',
      {
        maxDailySocialExports: '5',
        maxActiveStageBlocks: '3',
        maxCarouselSlides: '0',
        maxUploadBytes: '5242880',
        maxDailyExportsPerNetwork: '15',
        note: '',
      },
      FREE_POLICY,
      port,
      'en',
    );
    expect(invalid.ok).toBe(false);
    expect(port.updateQuotaPolicy).not.toHaveBeenCalled();

    const saved = await saveAdminQuotaPolicy(
      'free',
      {
        maxDailySocialExports: '2',
        maxActiveStageBlocks: '3',
        maxCarouselSlides: '10',
        maxUploadBytes: '5242880',
        maxDailyExportsPerNetwork: '15',
        note: 'Lower daily cap',
      },
      FREE_POLICY,
      port,
      'en',
    );
    expect(saved.ok).toBe(true);
    expect(saved.updated?.maxDailySocialExports).toBe(2);
    expect(port.updateQuotaPolicy).toHaveBeenCalledWith('free', {
      maxDailySocialExports: 2,
      note: 'Lower daily cap',
    });
  });

  it('executeSuspendReportAccount & executeRevokeReportHandle yêu cầu lý do 1..500 và trả phản hồi rõ', async () => {
    const port = createMockOpsPort();
    expect((await executeSuspendReportAccount('usr_1', '   ', port, 'en')).ok).toBe(false);
    const susp = await executeSuspendReportAccount('usr_1', 'Repeat phishing', port, 'en');
    expect(susp.ok).toBe(true);
    expect(port.suspendUserAccount).toHaveBeenCalledWith('usr_1', 'Repeat phishing');

    const rev = await executeRevokeReportHandle('prf_1', 'Verified trademark claim', port, 'en');
    expect(rev.ok).toBe(true);
    expect(rev.message).toContain('revoked-ab12cd34');
  });
});
