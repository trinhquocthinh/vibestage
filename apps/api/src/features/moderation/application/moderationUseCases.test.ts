import {
  ABUSE_REPORT_DECISION,
  ABUSE_REPORT_REASON,
  ABUSE_REPORT_STATUS,
  ABUSE_REPORT_TARGET_TYPE,
  ERROR_CODE,
  type AbuseReportDto,
} from '@vibestage/contracts';
import { describe, expect, it, vi } from 'vitest';
import { hmacSha256Hex } from '@api/shared/utils/crypto/hmacSign.js';
import { listAdminAbuseReports } from './listAdminAbuseReports.js';
import type { ModerationRepositoryPort } from './ports/moderationRepositoryPort.js';
import { resolveAbuseReport } from './resolveAbuseReport.js';
import { submitAbuseReport } from './submitAbuseReport.js';

const QUOTA_SECRET = 'unit-test-quota-secret-0123456789abcdef0123456789abcdef';
const FIXED_NOW = new Date('2026-12-03T10:00:35.000Z');

function createMockRepo(): ModerationRepositoryPort {
  return {
    consumeAbuseRateLimit: vi.fn(async () => true),
    findPublishedTarget: vi.fn(async () => ({
      targetType: ABUSE_REPORT_TARGET_TYPE.STAGE_PROFILE,
      targetId: 'stg_target_01',
    })),
    createAbuseReport: vi.fn(async (input) => ({
      id: input.id,
      targetType: input.targetType,
      targetId: input.targetId,
      reason: input.reason,
      details: input.details,
      status: ABUSE_REPORT_STATUS.OPEN,
      resolutionNote: null,
      resolvedByAdminEmail: null,
      createdAt: input.createdAt,
      resolvedAt: null,
    })),
    listAdminAbuseReports: vi.fn(async () => []),
    findAbuseReportById: vi.fn(async () => null),
    resolveAbuseReportAtomically: vi.fn(async () => null),
  };
}

describe('moderation application use cases (E5-S1-T2a, TC-036, TC-037)', () => {
  it('submitAbuseReport kiểm rate-limit trước khi tra target và trả 429 ERR_RATE_LIMITED khi vượt ngưỡng (TC-036)', async () => {
    const repo = createMockRepo();
    vi.mocked(repo.consumeAbuseRateLimit).mockResolvedValue(false);

    await expect(
      submitAbuseReport(
        {
          cfConnectingIp: '203.0.113.10',
          environment: 'production',
          quotaSecret: QUOTA_SECRET,
          body: {
            targetType: ABUSE_REPORT_TARGET_TYPE.STAGE_PROFILE,
            targetId: 'bad-handle',
            reason: ABUSE_REPORT_REASON.PHISHING,
          },
        },
        { moderationRepository: repo, now: () => FIXED_NOW },
      ),
    ).rejects.toMatchObject({ httpStatus: 429, code: ERROR_CODE.ERR_RATE_LIMITED });

    expect(repo.findPublishedTarget).not.toHaveBeenCalled();
    expect(repo.createAbuseReport).not.toHaveBeenCalled();
  });

  it('submitAbuseReport trả 404 ERR_NOT_FOUND khi target không tồn tại hoặc chưa published', async () => {
    const repo = createMockRepo();
    vi.mocked(repo.findPublishedTarget).mockResolvedValue(null);

    await expect(
      submitAbuseReport(
        {
          cfConnectingIp: '203.0.113.11',
          environment: 'production',
          quotaSecret: QUOTA_SECRET,
          body: {
            targetType: ABUSE_REPORT_TARGET_TYPE.SCENE,
            targetId: 'scn_missing',
            reason: ABUSE_REPORT_REASON.COPYRIGHT,
          },
        },
        { moderationRepository: repo, now: () => FIXED_NOW },
      ),
    ).rejects.toMatchObject({ httpStatus: 404, code: ERROR_CODE.ERR_NOT_FOUND });
  });

  it('submitAbuseReport băm HMAC bucketKey & reporterFingerprintHash, chuẩn hóa targetId và không lưu IP thô', async () => {
    const repo = createMockRepo();
    const expectedBucketKey = await hmacSha256Hex(QUOTA_SECRET, 'abuse-report:203.0.113.42');
    const expectedFingerprint = await hmacSha256Hex(QUOTA_SECRET, 'abuse-reporter:203.0.113.42');

    const created = await submitAbuseReport(
      {
        cfConnectingIp: '203.0.113.42',
        environment: 'production',
        quotaSecret: QUOTA_SECRET,
        body: {
          targetType: ABUSE_REPORT_TARGET_TYPE.STAGE_PROFILE,
          targetId: 'phish-creator',
          reason: ABUSE_REPORT_REASON.PHISHING,
          details: '  Suspicious URL  ',
        },
      },
      { moderationRepository: repo, now: () => FIXED_NOW, generateReportId: () => 'rep_fixed_01' },
    );

    expect(repo.consumeAbuseRateLimit).toHaveBeenCalledWith({
      bucketKey: expectedBucketKey,
      windowStartEpoch: Math.floor(FIXED_NOW.getTime() / 60_000) * 60,
      maxHitsPerWindow: 3,
    });
    expect(repo.createAbuseReport).toHaveBeenCalledWith({
      id: 'rep_fixed_01',
      targetType: ABUSE_REPORT_TARGET_TYPE.STAGE_PROFILE,
      targetId: 'stg_target_01',
      reason: ABUSE_REPORT_REASON.PHISHING,
      details: 'Suspicious URL',
      reporterFingerprintHash: expectedFingerprint,
      createdAt: FIXED_NOW.toISOString(),
    });
    expect(created.targetId).toBe('stg_target_01');
    expect(created.status).toBe(ABUSE_REPORT_STATUS.OPEN);
    expect('reporterFingerprintHash' in created).toBe(false);
  });

  it('listAdminAbuseReports gắn hạn slaDeadlineAt = createdAt + 24h cho từng mục hàng đợi', async () => {
    const repo = createMockRepo();
    vi.mocked(repo.listAdminAbuseReports).mockResolvedValue([
      {
        id: 'rep_1',
        targetType: ABUSE_REPORT_TARGET_TYPE.STAGE_PROFILE,
        targetId: 'stg_1',
        reason: ABUSE_REPORT_REASON.IMPERSONATION,
        details: null,
        status: ABUSE_REPORT_STATUS.OPEN,
        resolutionNote: null,
        resolvedByAdminEmail: null,
        createdAt: '2026-12-03T08:00:00.000Z',
        resolvedAt: null,
        targetLabel: 'creator-one',
        targetStatus: 'published',
        targetOwnerId: 'usr_1',
        targetOwnerAccountStatus: 'active',
      },
    ]);

    const res = await listAdminAbuseReports(
      { status: ABUSE_REPORT_STATUS.OPEN },
      { moderationRepository: repo },
    );
    expect(res.items).toHaveLength(1);
    expect(res.items[0]?.slaDeadlineAt).toBe('2026-12-04T08:00:00.000Z');
    expect(res.items[0]?.targetLabel).toBe('creator-one');
  });

  it('resolveAbuseReport xử lý 404, 400 (đã xử lý / race condition) và gọi atomic batch suspend + audit log', async () => {
    const repo = createMockRepo();
    await expect(
      resolveAbuseReport(
        {
          reportId: 'rep_none',
          adminEmail: 'admin@vibestage.test',
          body: { decision: ABUSE_REPORT_DECISION.SUSPEND, resolutionNote: 'Verified' },
        },
        { moderationRepository: repo, now: () => FIXED_NOW },
      ),
    ).rejects.toMatchObject({ httpStatus: 404, code: ERROR_CODE.ERR_NOT_FOUND });

    const openReport: AbuseReportDto = {
      id: 'rep_open_1',
      targetType: ABUSE_REPORT_TARGET_TYPE.SCENE,
      targetId: 'scn_bad_1',
      reason: ABUSE_REPORT_REASON.ILLEGAL_CONTENT,
      details: 'Policy violation',
      status: ABUSE_REPORT_STATUS.OPEN,
      resolutionNote: null,
      resolvedByAdminEmail: null,
      createdAt: '2026-12-03T09:00:00.000Z',
      resolvedAt: null,
    };
    vi.mocked(repo.findAbuseReportById).mockResolvedValue(openReport);

    // Giả lập race condition khi update atomic trả null -> 400 ERR_BAD_REQUEST.
    vi.mocked(repo.resolveAbuseReportAtomically).mockResolvedValueOnce(null);
    await expect(
      resolveAbuseReport(
        {
          reportId: 'rep_open_1',
          adminEmail: 'admin@vibestage.test',
          body: { decision: ABUSE_REPORT_DECISION.SUSPEND, resolutionNote: 'Verified violation' },
        },
        { moderationRepository: repo, now: () => FIXED_NOW, generateAuditLogId: () => 'aud_1' },
      ),
    ).rejects.toMatchObject({ httpStatus: 400, code: ERROR_CODE.ERR_BAD_REQUEST });

    const resolvedDto: AbuseReportDto = {
      ...openReport,
      status: ABUSE_REPORT_STATUS.ACTIONED_SUSPENDED,
      resolutionNote: 'Verified violation',
      resolvedByAdminEmail: 'admin@vibestage.test',
      resolvedAt: FIXED_NOW.toISOString(),
    };
    vi.mocked(repo.resolveAbuseReportAtomically).mockResolvedValueOnce(resolvedDto);

    const resolved = await resolveAbuseReport(
      {
        reportId: 'rep_open_1',
        adminEmail: 'admin@vibestage.test',
        body: { decision: ABUSE_REPORT_DECISION.SUSPEND, resolutionNote: '  Verified violation  ' },
      },
      { moderationRepository: repo, now: () => FIXED_NOW, generateAuditLogId: () => 'aud_2' },
    );
    expect(resolved.status).toBe(ABUSE_REPORT_STATUS.ACTIONED_SUSPENDED);
    expect(repo.resolveAbuseReportAtomically).toHaveBeenLastCalledWith({
      reportId: 'rep_open_1',
      nextStatus: ABUSE_REPORT_STATUS.ACTIONED_SUSPENDED,
      resolutionNote: 'Verified violation',
      resolvedByAdminEmail: 'admin@vibestage.test',
      resolvedAt: FIXED_NOW.toISOString(),
      shouldSuspendTarget: true,
      targetType: ABUSE_REPORT_TARGET_TYPE.SCENE,
      targetId: 'scn_bad_1',
      auditLogId: 'aud_2',
      auditAction: 'abuse_report_suspend',
    });
  });
});
