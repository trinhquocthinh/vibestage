import { describe, expect, it, vi } from 'vitest';
import {
  formatAdminReportSla,
  loadAdminModerationQueue,
  submitModerationResolution,
} from './orchestrateAdminModeration.js';
import {
  ModerationApiError,
  type AdminAbuseReportView,
  type ModerationApiPort,
} from './ports/moderationPort.js';
import { submitPublicAbuseReport } from './submitPublicAbuseReport.js';

function makeReport(overrides: Partial<AdminAbuseReportView> = {}): AdminAbuseReportView {
  return {
    id: 'rep_01',
    targetType: 'stage_profile',
    targetId: 'stg_01',
    reason: 'phishing',
    details: 'Suspicious link',
    status: 'open',
    resolutionNote: null,
    resolvedByAdminEmail: null,
    createdAt: '2026-12-03T08:00:00.000Z',
    resolvedAt: null,
    targetLabel: 'phish-creator',
    targetStatus: 'published',
    targetOwnerId: 'usr_01',
    targetOwnerAccountStatus: 'active',
    slaDeadlineAt: '2026-12-04T08:00:00.000Z',
    ...overrides,
  };
}

function createMockPort(): ModerationApiPort {
  return {
    submitReport: vi.fn<ModerationApiPort['submitReport']>(),
    listAdminReports: vi.fn<ModerationApiPort['listAdminReports']>(async () => [makeReport()]),
    resolveAdminReport: vi.fn<ModerationApiPort['resolveAdminReport']>(async (id, input) => ({
      ...makeReport({ id }),
      status: input.decision === 'suspend' ? 'actioned_suspended' : 'dismissed',
      resolutionNote: input.resolutionNote,
      resolvedByAdminEmail: 'admin@vibestage.test',
      resolvedAt: '2026-12-03T10:00:00.000Z',
    })),
  };
}

describe('orchestrateAdminModeration (E5-S1-T2b, S9)', () => {
  it('loadAdminModerationQueue trả ready khi thành công, forbidden khi 401/403 và error khi lỗi máy chủ', async () => {
    const port = createMockPort();

    const ready = await loadAdminModerationQueue('open', port, 'en');
    expect(ready.status).toBe('ready');
    if (ready.status === 'ready') expect(ready.items).toHaveLength(1);

    vi.mocked(port.listAdminReports).mockRejectedValueOnce(
      new ModerationApiError('ERR_ACCESS_JWT_INVALID', 401, 'Missing'),
    );
    expect(await loadAdminModerationQueue('open', port, 'en')).toEqual({
      status: 'forbidden',
      code: 'ERR_ACCESS_JWT_INVALID',
    });

    vi.mocked(port.listAdminReports).mockRejectedValueOnce(
      new ModerationApiError('ERR_FORBIDDEN_ADMIN_ONLY', 403, 'Forbidden'),
    );
    expect(await loadAdminModerationQueue('open', port, 'en')).toEqual({
      status: 'forbidden',
      code: 'ERR_FORBIDDEN_ADMIN_ONLY',
    });

    vi.mocked(port.listAdminReports).mockRejectedValueOnce(new Error('Network failure'));
    const failed = await loadAdminModerationQueue('open', port, 'en');
    expect(failed.status).toBe('error');
  });

  it('submitModerationResolution chặn ghi chú rỗng, gọi resolveAdminReport khi hợp lệ và map lỗi 401/403', async () => {
    const port = createMockPort();

    const invalid = await submitModerationResolution(
      { reportId: 'rep_01', decision: 'suspend', resolutionNote: '   ' },
      port,
      'en',
    );
    expect(invalid.ok).toBe(false);
    expect(port.resolveAdminReport).not.toHaveBeenCalled();

    const ok = await submitModerationResolution(
      { reportId: 'rep_01', decision: 'suspend', resolutionNote: '  Confirmed phishing  ' },
      port,
      'en',
    );
    expect(ok.ok).toBe(true);
    expect(port.resolveAdminReport).toHaveBeenCalledWith('rep_01', {
      decision: 'suspend',
      resolutionNote: 'Confirmed phishing',
    });

    vi.mocked(port.resolveAdminReport).mockRejectedValueOnce(
      new ModerationApiError('ERR_ACCESS_JWT_INVALID', 401, 'Expired'),
    );
    const denied = await submitModerationResolution(
      { reportId: 'rep_01', decision: 'dismiss', resolutionNote: 'False alarm' },
      port,
      'en',
    );
    expect(denied).toEqual({ ok: false, forbiddenCode: 'ERR_ACCESS_JWT_INVALID', message: '' });
  });

  it('submitPublicAbuseReport & formatAdminReportSla xử lý thành công, lỗi 429 và định dạng SLA chuẩn', async () => {
    const port = createMockPort();
    vi.mocked(port.submitReport).mockResolvedValueOnce(makeReport());
    const ok = await submitPublicAbuseReport(
      { targetHandle: 'phish-creator', reason: 'phishing', details: '  Link fake  ' },
      port,
      'en',
    );
    expect(ok).toEqual({ ok: true });
    expect(port.submitReport).toHaveBeenCalledWith({
      targetType: 'stage_profile',
      targetId: 'phish-creator',
      reason: 'phishing',
      details: 'Link fake',
    });

    vi.mocked(port.submitReport).mockRejectedValueOnce(
      new ModerationApiError('ERR_RATE_LIMITED', 429, 'Too many requests.'),
    );
    const rateLimited = await submitPublicAbuseReport(
      { targetHandle: 'phish-creator', reason: 'copyright', details: '' },
      port,
      'en',
    );
    expect(rateLimited.ok).toBe(false);

    const openSla = formatAdminReportSla(makeReport(), Date.parse('2026-12-04T06:00:00.000Z'), 'en');
    expect(openSla).toEqual({ text: '02h 00m left', urgency: 'urgent' });

    const closedSla = formatAdminReportSla(
      makeReport({ status: 'actioned_suspended' }),
      Date.parse('2026-12-04T06:00:00.000Z'),
      'en',
    );
    expect(closedSla).toEqual({ text: 'actioned suspended', urgency: 'normal' });
  });
});
