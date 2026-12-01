import { describe, expect, it } from 'vitest';
import { normalizeQuotaPolicy, resolvePosterByteLimit } from './quotaPolicy.js';

describe('quotaPolicy domain helpers (BR-012)', () => {
  it('chuẩn hóa đầy đủ ngưỡng nguyên không âm cho các gói guest/free/pro', () => {
    expect(
      normalizeQuotaPolicy({
        plan: 'free',
        maxDailySocialExports: 20.9,
        maxActiveStageBlocks: 3,
        maxCarouselSlides: -5,
        maxUploadBytes: 5_242_880,
        maxDailyExportsPerNetwork: Number.NaN,
        updatedAt: '2026-12-01T00:00:00.000Z',
      }),
    ).toEqual({
      plan: 'free',
      maxDailySocialExports: 20,
      maxActiveStageBlocks: 3,
      maxCarouselSlides: 0,
      maxUploadBytes: 5_242_880,
      maxDailyExportsPerNetwork: 0,
      updatedAt: '2026-12-01T00:00:00.000Z',
    });
  });

  it('resolvePosterByteLimit ưu tiên maxUploadBytes động khi hợp lệ và rơi về fallback nếu thiếu hoặc bằng 0', () => {
    expect(resolvePosterByteLimit({ maxUploadBytes: 1_048_576 }, 5_242_880)).toBe(1_048_576);
    expect(resolvePosterByteLimit({ maxUploadBytes: 0 }, 5_242_880)).toBe(5_242_880);
    expect(resolvePosterByteLimit(null, 5_242_880)).toBe(5_242_880);
  });
});
