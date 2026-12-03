import { describe, expect, it } from 'vitest';
import {
  computeCleanupCutoffs,
  selectBlocksToArchiveOnDowngrade,
  selectOrphanR2Keys,
} from './cronRetentionPolicy.js';

describe('cronRetentionPolicy (E5-S3-T1, BR-050, BR-051, BR-055, TR-4)', () => {
  it('tính toán cộng/trừ tháng UTC an toàn cuối tháng (không nhảy tháng 3 khi 31/3 - 13 tháng hoặc năm nhuận và +6 tháng waitlist)', () => {
    expect(computeCleanupCutoffs(new Date('2026-03-31T02:00:00.000Z')).eventsCutoffUtcDate).toBe(
      '2025-02-28',
    );
    expect(computeCleanupCutoffs(new Date('2025-03-31T02:00:00.000Z')).eventsCutoffUtcDate).toBe(
      '2024-02-29',
    );
    expect(
      computeCleanupCutoffs(new Date('2027-02-27T23:59:59.000Z'), '2026-08-31T02:00:00.000Z')
        .shouldPurgeWaitlist,
    ).toBe(false);
    expect(
      computeCleanupCutoffs(new Date('2027-02-28T02:00:00.000Z'), '2026-08-31T02:00:00.000Z')
        .shouldPurgeWaitlist,
    ).toBe(true);
  });

  it('tính chính xác các mốc cắt UTC (-7d, -13m, +6m waitlist, -24h R2 orphan)', () => {
    const now = new Date('2026-12-03T02:00:00.000Z');
    const withoutBeta = computeCleanupCutoffs(now);
    expect(withoutBeta.quotaCutoffUtcDate).toBe('2026-11-26');
    expect(withoutBeta.rateLimitCutoffEpochSec).toBe(Math.floor((now.getTime() - 7 * 86_400_000) / 1000));
    expect(withoutBeta.sessionCutoffIso).toBe('2026-12-03T02:00:00.000Z');
    expect(withoutBeta.eventsCutoffUtcDate).toBe('2025-11-03');
    expect(withoutBeta.shouldPurgeWaitlist).toBe(false);
    expect(withoutBeta.r2OrphanCutoffMs).toBe(now.getTime() - 24 * 60 * 60 * 1000);

    // Chưa đủ 6 tháng từ ngày mở Beta -> giữ nguyên waitlist; đủ/quá 6 tháng -> dọn sạch.
    expect(computeCleanupCutoffs(now, '2026-07-01T00:00:00.000Z').shouldPurgeWaitlist).toBe(false);
    expect(computeCleanupCutoffs(now, '2026-06-03T02:00:00.000Z').shouldPurgeWaitlist).toBe(true);
    expect(computeCleanupCutoffs(now, 'not-a-valid-date').shouldPurgeWaitlist).toBe(false);
  });

  it('chọn đúng block cần chuyển sang archived_by_downgrade: giữ tối đa N block free đầu, lưu trữ mọi block pro & free vượt trần', () => {
    const archived = selectBlocksToArchiveOnDowngrade(
      [
        { id: 'blk_1', presetTier: 'free' },
        { id: 'blk_2', presetTier: 'pro' },
        { id: 'blk_3', presetTier: 'free' },
        { id: 'blk_4', presetTier: 'free' },
        { id: 'blk_5', presetTier: 'free' },
        { id: 'blk_6', presetTier: 'pro' },
      ],
      3,
    );
    expect(archived).toEqual(['blk_2', 'blk_5', 'blk_6']);
    expect(selectBlocksToArchiveOnDowngrade([{ id: 'blk_a', presetTier: 'free' }], 0)).toEqual(['blk_a']);
  });

  it('chỉ chọn object R2 mồ côi khi không nằm trong tập tham chiếu D1 VÀ đã cũ hơn ngưỡng an toàn 24h', () => {
    const cutoff = 1_700_000_000_000;
    const referenced = new Set(['og/prf_1.png', 'posters/scn_1.png', 'media/usr_1.png']);
    const orphans = selectOrphanR2Keys(
      [
        { key: 'og/prf_1.png', uploadedMs: cutoff - 10_000 },
        { key: 'posters/scn_1.png', uploadedMs: cutoff - 10_000 },
        { key: 'media/usr_1.png', uploadedMs: cutoff - 10_000 },
        { key: 'orphan/too-fresh.png', uploadedMs: cutoff + 1 },
        { key: 'orphan/exact-cutoff.png', uploadedMs: cutoff },
        { key: 'orphan/old.png', uploadedMs: cutoff - 5_000 },
      ],
      referenced,
      cutoff,
    );
    expect(orphans).toEqual(['orphan/exact-cutoff.png', 'orphan/old.png']);
  });
});
