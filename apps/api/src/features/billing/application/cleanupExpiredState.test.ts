import { describe, expect, it, vi } from 'vitest';
import { cleanupExpiredState } from './cleanupExpiredState.js';
import type { OrphanR2StoragePort, StateCleanupRepositoryPort } from './ports/stateCleanupPort.js';

function createMockDeps() {
  const repo: StateCleanupRepositoryPort = {
    deleteExpiredDailyExportQuotas: vi.fn(async () => 4),
    deleteExpiredRateLimitBuckets: vi.fn(async () => 7),
    deleteExpiredSessions: vi.fn(async () => 3),
    deleteExpiredProductEvents: vi.fn(async () => 12),
    purgeAllWaitlistSignups: vi.fn(async () => 5),
    getFreeMaxActiveStageBlocks: vi.fn(async () => 3),
    listExpiredProUserIds: vi.fn(async () => ['usr_pro_expired']),
    listPublishedStageBlocksForUser: vi.fn(async () => [
      { id: 'b1', presetTier: 'free' as const },
      { id: 'b2', presetTier: 'pro' as const },
      { id: 'b3', presetTier: 'free' as const },
      { id: 'b4', presetTier: 'free' as const },
      { id: 'b5', presetTier: 'free' as const },
    ]),
    downgradeExpiredProUser: vi.fn(async () => ({
      downgraded: true,
      archivedScenes: 1,
      archivedBlocks: 2,
    })),
    listReferencedR2Keys: vi.fn(async () => new Set(['og/prf_1.png', 'posters/scn_1.png'])),
  };

  const now = new Date('2026-12-03T02:00:00.000Z');
  const oldMs = now.getTime() - 30 * 60 * 60 * 1000;
  const freshMs = now.getTime() - 2 * 60 * 60 * 1000;

  const storage: OrphanR2StoragePort = {
    listObjectsPage: vi
      .fn()
      .mockResolvedValueOnce({
        objects: [
          { key: 'og/prf_1.png', uploadedMs: oldMs },
          { key: 'orphan/old-1.png', uploadedMs: oldMs },
        ],
        truncated: true,
        cursor: 'page-2',
      })
      .mockResolvedValueOnce({
        objects: [
          { key: 'orphan/fresh.png', uploadedMs: freshMs },
          { key: 'orphan/old-2.png', uploadedMs: oldMs },
        ],
        truncated: false,
      }),
    deleteObjects: vi.fn(async () => {}),
  };

  return { now, repo, storage };
}

describe('cleanupExpiredState (E5-S3-T1, 6 tác vụ Cron 02:00 UTC)', () => {
  it('thực thi đủ 6 tác vụ, phân trang R2, giữ nguyên ảnh OG + file mới < 24h và chỉ xóa waitlist khi quá 6 tháng sau Beta', async () => {
    const { now, repo, storage } = createMockDeps();
    const summary = await cleanupExpiredState({
      now,
      publicBetaOpenedAtIso: '2026-05-01T00:00:00.000Z',
      repo,
      storage,
    });

    expect(summary).toEqual({
      deletedQuotas: 4,
      deletedRateLimitBuckets: 7,
      deletedSessions: 3,
      deletedProductEvents: 12,
      deletedWaitlistSignups: 5,
      downgradedUsers: 1,
      archivedScenes: 1,
      archivedBlocks: 2,
      deletedR2Orphans: 2,
      r2ScanTruncated: false,
    });
    expect(repo.purgeAllWaitlistSignups).toHaveBeenCalledTimes(1);
    expect(repo.downgradeExpiredProUser).toHaveBeenCalledWith({
      userId: 'usr_pro_expired',
      blockIdsToArchive: ['b2', 'b5'],
      nowIso: '2026-12-03T02:00:00.000Z',
    });
    expect(storage.deleteObjects).toHaveBeenCalledWith(['orphan/old-1.png', 'orphan/old-2.png']);
  });

  it('không xóa waitlist_signups khi chưa cấu hình PUBLIC_BETA_OPENED_AT hoặc chưa đủ 6 tháng', async () => {
    const { now, repo, storage } = createMockDeps();
    const summary = await cleanupExpiredState({ now, repo, storage });
    expect(summary.deletedWaitlistSignups).toBe(0);
    expect(repo.purgeAllWaitlistSignups).not.toHaveBeenCalled();
  });

  it('không cộng downgradedUsers khi khách hàng vừa gia hạn trước khi batch hạ gói thực thi (downgraded=false)', async () => {
    const { now, repo, storage } = createMockDeps();
    vi.mocked(repo.downgradeExpiredProUser).mockResolvedValueOnce({
      downgraded: false,
      archivedScenes: 0,
      archivedBlocks: 0,
    });
    const summary = await cleanupExpiredState({ now, repo, storage });
    expect(summary.downgradedUsers).toBe(0);
    expect(summary.archivedScenes).toBe(0);
    expect(summary.archivedBlocks).toBe(0);
  });
});
