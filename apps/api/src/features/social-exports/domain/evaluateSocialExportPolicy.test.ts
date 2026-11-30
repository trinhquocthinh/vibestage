import { describe, expect, it } from 'vitest';
import { AppError, ERROR_CODE } from '@api/shared/errors/AppError.js';
import { evaluateSocialExportPolicy } from './evaluateSocialExportPolicy.js';

const FREE_PRESET = {
  id: 'preset_3d_tilt',
  tier: 'free' as const,
  status: 'active' as const,
  licenseVerified: true,
};

const PRO_PRESET = {
  id: 'preset_cube_showcase',
  tier: 'pro' as const,
  status: 'active' as const,
  licenseVerified: true,
};

const GUEST_QUOTA = { maxDailySocialExports: 3, maxCarouselSlides: 10 };
const PRO_QUOTA = { maxDailySocialExports: 500, maxCarouselSlides: 10 };

function expectAppError(fn: () => unknown, status: number, code: string) {
  try {
    fn();
    expect.unreachable(`Kỳ vọng ném AppError(${code})`);
  } catch (err) {
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).httpStatus).toBe(status);
    expect((err as AppError).code).toBe(code);
  }
}

describe('evaluateSocialExportPolicy (SPEC-005, TC-012..TC-016)', () => {
  it('TC-012 & BR-022: guest xuất mẫu free 4:5 ở 2/3 lượt trả 1080x1350, ép platform_badge và còn 1 lượt', () => {
    const decision = evaluateSocialExportPolicy({
      plan: 'guest',
      preset: FREE_PRESET,
      aspectRatio: '4:5',
      scale: '1x',
      slidesLength: 1,
      signatureMode: 'none',
      quotaPolicy: GUEST_QUOTA,
      currentExportCount: 2,
    });

    expect(decision).toEqual({
      slideCount: 1,
      effectiveSignature: { mode: 'platform_badge', customHandle: null },
      resolutionPx: { width: 1080, height: 1350 },
      remainingDailyQuota: 1,
    });
  });

  it('TC-013: chặn 429 ERR_DAILY_QUOTA_EXCEEDED khi đã dùng đủ hạn mức ngày', () => {
    expectAppError(
      () =>
        evaluateSocialExportPolicy({
          plan: 'guest',
          preset: FREE_PRESET,
          aspectRatio: '4:5',
          scale: '1x',
          requestedSlideCount: 1,
          quotaPolicy: GUEST_QUOTA,
          currentExportCount: 3,
        }),
      429,
      ERROR_CODE.ERR_DAILY_QUOTA_EXCEEDED,
    );
  });

  it('TC-014: chặn guest và free dùng mẫu pro hoặc scale 2x/4x bằng 403 ERR_PRO_PLAN_REQUIRED', () => {
    for (const plan of ['guest', 'free'] as const) {
      const base = {
        plan,
        aspectRatio: '1:1' as const,
        requestedSlideCount: 1,
        quotaPolicy: GUEST_QUOTA,
        currentExportCount: 0,
      };
      expectAppError(
        () => evaluateSocialExportPolicy({ ...base, preset: PRO_PRESET, scale: '1x' }),
        403,
        ERROR_CODE.ERR_PRO_PLAN_REQUIRED,
      );
      expectAppError(
        () => evaluateSocialExportPolicy({ ...base, preset: FREE_PRESET, scale: '2x' }),
        403,
        ERROR_CODE.ERR_PRO_PLAN_REQUIRED,
      );
    }
  });

  it('TC-015: chấp nhận Carousel 5 trang, từ chối 0 hoặc 12 trang (422) và thiếu slideCount (400)', () => {
    const ok = evaluateSocialExportPolicy({
      plan: 'free',
      preset: FREE_PRESET,
      aspectRatio: '16:9',
      scale: '1x',
      slidesLength: 5,
      quotaPolicy: { maxDailySocialExports: 20, maxCarouselSlides: 10 },
      currentExportCount: 4,
    });
    expect(ok.slideCount).toBe(5);
    expect(ok.resolutionPx).toEqual({ width: 1920, height: 1080 });
    expect(ok.remainingDailyQuota).toBe(16);

    for (const invalidCount of [0, 12]) {
      expectAppError(
        () =>
          evaluateSocialExportPolicy({
            plan: 'free',
            preset: FREE_PRESET,
            aspectRatio: '1:1',
            scale: '1x',
            requestedSlideCount: invalidCount,
            quotaPolicy: { maxDailySocialExports: 20, maxCarouselSlides: 10 },
            currentExportCount: 0,
          }),
        422,
        ERROR_CODE.ERR_CAROUSEL_SLIDE_LIMIT,
      );
    }

    expectAppError(
      () =>
        evaluateSocialExportPolicy({
          plan: 'free',
          preset: FREE_PRESET,
          aspectRatio: '1:1',
          scale: '1x',
          quotaPolicy: { maxDailySocialExports: 20, maxCarouselSlides: 10 },
          currentExportCount: 0,
        }),
      400,
      ERROR_CODE.ERR_BAD_REQUEST,
    );
  });

  it('TC-016: pro được dùng scale 2x, mẫu pro, mode none và custom_handle hợp lệ; từ chối handle sai (422)', () => {
    const customOk = evaluateSocialExportPolicy({
      plan: 'pro',
      preset: PRO_PRESET,
      aspectRatio: '1:1',
      scale: '2x',
      requestedSlideCount: 1,
      signatureMode: 'custom_handle',
      customHandleValidation: { ok: true, handle: '@minh.design' },
      quotaPolicy: PRO_QUOTA,
      currentExportCount: 10,
    });
    expect(customOk.resolutionPx).toEqual({ width: 2160, height: 2160 });
    expect(customOk.effectiveSignature).toEqual({ mode: 'custom_handle', customHandle: '@minh.design' });

    const noneOk = evaluateSocialExportPolicy({
      plan: 'pro',
      preset: PRO_PRESET,
      aspectRatio: '16:9',
      scale: '4x',
      requestedSlideCount: 2,
      signatureMode: 'none',
      quotaPolicy: PRO_QUOTA,
      currentExportCount: 0,
    });
    expect(noneOk.resolutionPx).toEqual({ width: 7680, height: 4320 });
    expect(noneOk.effectiveSignature).toEqual({ mode: 'none', customHandle: null });

    expectAppError(
      () =>
        evaluateSocialExportPolicy({
          plan: 'pro',
          preset: PRO_PRESET,
          aspectRatio: '1:1',
          scale: '2x',
          requestedSlideCount: 1,
          signatureMode: 'custom_handle',
          customHandleValidation: { ok: false, reason: 'Invalid signature handle.' },
          quotaPolicy: PRO_QUOTA,
          currentExportCount: 0,
        }),
      422,
      ERROR_CODE.ERR_INVALID_SIGNATURE_HANDLE,
    );
  });

  it('trả 404 ERR_PRESET_NOT_FOUND nếu mẫu thiếu, ở trạng thái draft hoặc chưa xác minh bản quyền', () => {
    const invalidPresets = [
      null,
      { ...FREE_PRESET, status: 'draft' as const },
      { ...FREE_PRESET, licenseVerified: false },
    ];
    for (const preset of invalidPresets) {
      expectAppError(
        () =>
          evaluateSocialExportPolicy({
            plan: 'guest',
            preset,
            aspectRatio: '1:1',
            scale: '1x',
            requestedSlideCount: 1,
            quotaPolicy: GUEST_QUOTA,
            currentExportCount: 0,
          }),
        404,
        ERROR_CODE.ERR_PRESET_NOT_FOUND,
      );
    }
  });

  it('TC-061: guest còn lượt cookie nhưng chạm trần mạng 30/30 bị chặn 429 và tính remaining theo min(cookie, network)', () => {
    const guestWithNet = { ...GUEST_QUOTA, maxDailyExportsPerNetwork: 30 };
    expectAppError(
      () =>
        evaluateSocialExportPolicy({
          plan: 'guest',
          preset: FREE_PRESET,
          aspectRatio: '4:5',
          scale: '1x',
          requestedSlideCount: 1,
          quotaPolicy: guestWithNet,
          currentExportCount: 1,
          currentNetworkExportCount: 30,
        }),
      429,
      ERROR_CODE.ERR_DAILY_QUOTA_EXCEEDED,
    );

    const nearNetCap = evaluateSocialExportPolicy({
      plan: 'guest',
      preset: FREE_PRESET,
      aspectRatio: '4:5',
      scale: '1x',
      requestedSlideCount: 1,
      quotaPolicy: guestWithNet,
      currentExportCount: 0,
      currentNetworkExportCount: 29,
    });
    expect(nearNetCap.remainingDailyQuota).toBe(1);
  });
});
