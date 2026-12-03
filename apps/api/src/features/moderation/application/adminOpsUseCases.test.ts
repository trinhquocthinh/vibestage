import { ERROR_CODE } from '@vibestage/contracts';
import { describe, expect, it, vi } from 'vitest';
import { sha256Hex } from '@api/shared/utils/crypto/hmacSign.js';
import { getAdminWeeklyMetrics } from './getAdminWeeklyMetrics.js';
import { listAdminAuditLogs } from './listAdminAuditLogs.js';
import { listAdminQuotaPolicies } from './listAdminQuotaPolicies.js';
import type { AdminOpsRepositoryPort, WeeklyMetricsRepositoryPort } from './ports/adminOpsRepositoryPort.js';
import { revokeStageHandle } from './revokeStageHandle.js';
import { suspendUserAccount } from './suspendUserAccount.js';
import { updateAdminQuotaPolicy } from './updateAdminQuotaPolicy.js';

const FIXED_NOW = new Date('2026-12-03T12:00:00.000Z');

function createMockAdminOpsRepo(): AdminOpsRepositoryPort {
  return {
    listQuotaPolicies: vi.fn(async () => [
      {
        plan: 'free' as const,
        maxDailySocialExports: 5,
        maxActiveStageBlocks: 3,
        maxCarouselSlides: 10,
        maxUploadBytes: 5_242_880,
        maxDailyExportsPerNetwork: 15,
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    ]),
    findQuotaPolicyByPlan: vi.fn(async (plan) =>
      plan === 'free'
        ? {
            plan: 'free' as const,
            maxDailySocialExports: 5,
            maxActiveStageBlocks: 3,
            maxCarouselSlides: 10,
            maxUploadBytes: 5_242_880,
            maxDailyExportsPerNetwork: 15,
            updatedAt: '2026-12-01T00:00:00.000Z',
          }
        : null,
    ),
    updateQuotaPolicyWithAudit: vi.fn(async (input) => input.updatedPolicy),
    findUserWithIdentities: vi.fn(async (userId) =>
      userId === 'usr_target'
        ? {
            id: 'usr_target',
            accountStatus: 'active',
            identities: [{ provider: 'github', providerSubject: '  gh_9988  ' }],
          }
        : null,
    ),
    suspendUserAccountAtomically: vi.fn(async () => {}),
    findStageProfileForRevoke: vi.fn(async (profileId) =>
      profileId === 'prf_Ab12Cd34Ef56'
        ? { id: 'prf_Ab12Cd34Ef56', handle: 'nike-official', status: 'published' }
        : null,
    ),
    isStageHandleTaken: vi.fn(async () => false),
    revokeStageHandleAtomically: vi.fn(async (input) => ({
      applied: true,
      temporaryHandle: input.temporaryHandle,
    })),
    listAdminAuditLogs: vi.fn(async () => []),
  };
}

describe('adminOps application use cases (E5-S1-T3a, TC-068, TC-069, TC-072)', () => {
  it('listAdminQuotaPolicies & updateAdminQuotaPolicy cập nhật ngưỡng và ghi admin_audit_log (TC-068)', async () => {
    const repo = createMockAdminOpsRepo();
    expect((await listAdminQuotaPolicies({ adminOpsRepository: repo })).items).toHaveLength(1);

    await expect(
      updateAdminQuotaPolicy(
        { plan: 'pro', adminEmail: 'admin@vibestage.test', body: { maxDailySocialExports: 50 } },
        { adminOpsRepository: repo, now: () => FIXED_NOW },
      ),
    ).rejects.toMatchObject({ httpStatus: 404, code: ERROR_CODE.ERR_NOT_FOUND });

    const updated = await updateAdminQuotaPolicy(
      {
        plan: 'free',
        adminEmail: 'admin@vibestage.test',
        body: { maxDailySocialExports: 2, note: 'Tighten free tier' },
      },
      { adminOpsRepository: repo, now: () => FIXED_NOW, generateAuditLogId: () => 'aud_quota_1' },
    );
    expect(updated.maxDailySocialExports).toBe(2);
    expect(repo.updateQuotaPolicyWithAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        auditLogId: 'aud_quota_1',
        adminEmail: 'admin@vibestage.test',
        auditNote: 'Tighten free tier',
      }),
    );
  });

  it('suspendUserAccount băm đúng sha256Hex(providerSubject.trim()) cho blocked_identities và chặn 404 (TC-069)', async () => {
    const repo = createMockAdminOpsRepo();
    await expect(
      suspendUserAccount(
        { userId: 'usr_missing', adminEmail: 'admin@vibestage.test', body: { reason: 'Spam' } },
        { adminOpsRepository: repo, now: () => FIXED_NOW },
      ),
    ).rejects.toMatchObject({ httpStatus: 404, code: ERROR_CODE.ERR_NOT_FOUND });

    const expectedHash = await sha256Hex('gh_9988');
    const res = await suspendUserAccount(
      { userId: 'usr_target', adminEmail: 'admin@vibestage.test', body: { reason: 'Repeat phishing' } },
      { adminOpsRepository: repo, now: () => FIXED_NOW, generateAuditLogId: () => 'aud_susp_1' },
    );
    expect(res).toEqual({ suspended: true, userId: 'usr_target', blockedIdentityCount: 1 });
    expect(repo.suspendUserAccountAtomically).toHaveBeenCalledWith({
      userId: 'usr_target',
      reason: 'Repeat phishing',
      adminEmail: 'admin@vibestage.test',
      auditLogId: 'aud_susp_1',
      nowIso: FIXED_NOW.toISOString(),
      blockedIdentities: [{ provider: 'github', providerSubjectHash: expectedHash }],
    });
  });

  it('revokeStageHandle chặn 404, chặn handle đã revoked-* (400) và xử lý đụng UNIQUE bằng hậu tố (TC-072)', async () => {
    const repo = createMockAdminOpsRepo();
    await expect(
      revokeStageHandle(
        { profileId: 'prf_none', adminEmail: 'admin@vibestage.test', body: { reason: 'TM' } },
        { adminOpsRepository: repo, now: () => FIXED_NOW },
      ),
    ).rejects.toMatchObject({ httpStatus: 404, code: ERROR_CODE.ERR_NOT_FOUND });

    vi.mocked(repo.findStageProfileForRevoke).mockResolvedValueOnce({
      id: 'prf_done',
      handle: 'revoked-12345678',
      status: 'draft',
    });
    await expect(
      revokeStageHandle(
        { profileId: 'prf_done', adminEmail: 'admin@vibestage.test', body: { reason: 'TM' } },
        { adminOpsRepository: repo, now: () => FIXED_NOW },
      ),
    ).rejects.toMatchObject({ httpStatus: 400, code: ERROR_CODE.ERR_BAD_REQUEST });

    vi.mocked(repo.isStageHandleTaken).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const revoked = await revokeStageHandle(
      {
        profileId: 'prf_Ab12Cd34Ef56',
        adminEmail: 'admin@vibestage.test',
        body: { reason: 'Trademark claim' },
      },
      { adminOpsRepository: repo, now: () => FIXED_NOW, generateAuditLogId: () => 'aud_rev_1' },
    );
    expect(revoked).toEqual({
      revoked: true,
      profileId: 'prf_Ab12Cd34Ef56',
      revokedHandle: 'nike-official',
      temporaryHandle: 'revoked-ab12cd34-1',
    });

    // Race condition: handle vừa bị thay đổi/thu hồi bởi request đồng thời -> repo trả applied=false -> 400:
    vi.mocked(repo.revokeStageHandleAtomically).mockResolvedValueOnce({
      applied: false,
      temporaryHandle: 'revoked-ab12cd34',
    });
    await expect(
      revokeStageHandle(
        {
          profileId: 'prf_Ab12Cd34Ef56',
          adminEmail: 'admin@vibestage.test',
          body: { reason: 'Duplicate click' },
        },
        { adminOpsRepository: repo, now: () => FIXED_NOW },
      ),
    ).rejects.toMatchObject({ httpStatus: 400, code: ERROR_CODE.ERR_BAD_REQUEST });
  });

  it('getAdminWeeklyMetrics & listAdminAuditLogs trả dữ liệu tổng hợp chuẩn', async () => {
    const opsRepo = createMockAdminOpsRepo();
    const metricsRepo: WeeklyMetricsRepositoryPort = {
      listEventsSince: vi.fn(async () => [
        {
          name: 'preset_opened',
          measurementId: 'm1',
          elapsedMs: null,
          occurredAt: '2026-12-02T10:00:00.000Z',
        },
      ]),
      listSignupsSince: vi.fn(async () => [{ signupSource: 'remix', createdAt: '2026-12-02T11:00:00.000Z' }]),
    };

    const metrics = await getAdminWeeklyMetrics(
      { weeks: 2 },
      { weeklyMetricsRepository: metricsRepo, now: () => FIXED_NOW },
    );
    expect(metrics.weeks).toHaveLength(2);
    expect(metrics.totalEvents).toBe(1);
    expect(metrics.weeks[1]?.viralSignups).toBe(1);

    expect((await listAdminAuditLogs({ limit: 25 }, { adminOpsRepository: opsRepo })).items).toEqual([]);
    expect(opsRepo.listAdminAuditLogs).toHaveBeenCalledWith(25);
  });
});
