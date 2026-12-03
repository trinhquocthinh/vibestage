import { describe, expect, it, vi } from 'vitest';
import {
  executeAccountDeletion,
  executeAccountExport,
  loadAccountSettings,
  recordProUpgradeIntent,
} from './orchestrateAccountSettings.js';
import { AccountSettingsApiError, type AccountSettingsPort } from './ports/accountSettingsPort.js';

function createMockPort(): AccountSettingsPort {
  return {
    getSession: vi.fn(async () => ({
      authenticated: true,
      proIntentRecorded: false,
      user: {
        id: 'usr_1',
        email: 'minh@studio.dev',
        displayName: 'Minh Tran',
        avatarUrl: null,
        subscriptionPlan: 'free' as const,
        preferredLocale: 'en' as const,
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    })),
    getMyStageOverview: vi.fn(async () => ({
      profile: { handle: 'minh-design', blocks: [{ status: 'published' }] },
      profileViews: 320,
      scenes: [{ remixCount: 4 }, { remixCount: 6 }],
    })),
    recordProIntentClick: vi.fn(async () => {}),
    downloadAccountExportJson: vi.fn(async () => '{"account":{"id":"usr_1"}}'),
    saveJsonFile: vi.fn(),
    deleteAccount: vi.fn(async () => {}),
    logout: vi.fn(async () => {}),
  };
}

describe('orchestrateAccountSettings (E5-S2-T2, S8, F-28, BR-043, BR-044)', () => {
  it('loadAccountSettings trả unauthenticated khi chưa đăng nhập và trả đủ user + thống kê thật khi đã đăng nhập', async () => {
    const port = createMockPort();
    vi.mocked(port.getSession).mockResolvedValueOnce({
      authenticated: false,
      user: null,
      proIntentRecorded: false,
    });
    expect(await loadAccountSettings(port, 'en')).toEqual({ status: 'unauthenticated' });

    const ready = await loadAccountSettings(port, 'en');
    expect(ready.status).toBe('ready');
    if (ready.status === 'ready') {
      expect(ready.user.email).toBe('minh@studio.dev');
      expect(ready.stats).toEqual({
        handle: 'minh-design',
        profileViews: 320,
        sceneCount: 2,
        totalRemixes: 10,
        activeBlockCount: 1,
      });
      expect(ready.proIntentRecorded).toBe(false);
    }
  });

  it('recordProUpgradeIntent gọi POST /api/v1/events đúng 1 lần và không gửi trùng khi đã ghi nhận', async () => {
    const port = createMockPort();
    expect(await recordProUpgradeIntent(true, port, 'en')).toEqual({ ok: true, recorded: true });
    expect(port.recordProIntentClick).not.toHaveBeenCalled();

    expect(await recordProUpgradeIntent(false, port, 'en')).toEqual({ ok: true, recorded: true });
    expect(port.recordProIntentClick).toHaveBeenCalledTimes(1);
  });

  it('executeAccountExport gọi port.saveJsonFile ở infrastructure và executeAccountDeletion chặn chuỗi sai / map lỗi 422', async () => {
    const port = createMockPort();
    const exported = await executeAccountExport(port, 'en');
    expect(exported.ok).toBe(true);
    expect(port.saveJsonFile).toHaveBeenCalledWith(
      '{"account":{"id":"usr_1"}}',
      'vibestage-account-export.json',
    );

    const badConfirm = await executeAccountDeletion('delete', port, 'en');
    expect(badConfirm.ok).toBe(false);
    expect(port.deleteAccount).not.toHaveBeenCalled();

    vi.mocked(port.deleteAccount).mockRejectedValueOnce(
      new AccountSettingsApiError('ERR_DELETE_CONFIRMATION_MISMATCH', 422, 'Mismatch'),
    );
    const serverErr = await executeAccountDeletion('DELETE', port, 'en');
    expect(serverErr.ok).toBe(false);

    const deleted = await executeAccountDeletion('DELETE', port, 'en');
    expect(deleted.ok).toBe(true);
    expect(port.deleteAccount).toHaveBeenCalledWith('DELETE');
  });
});
