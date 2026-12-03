import { describe, expect, it } from 'vitest';
import {
  canRevokeReportHandle,
  canSuspendReportAccount,
  createQuotaPolicyDraft,
  formatPercentRatio,
  formatSignupSourcesSummary,
  isWeeklyFunnelEmpty,
  validateQuotaPolicyDraft,
} from './adminOpsViewPolicy.js';

const GUEST_SEED_POLICY = {
  plan: 'guest' as const,
  maxDailySocialExports: 3,
  maxActiveStageBlocks: 0,
  maxCarouselSlides: 10,
  maxUploadBytes: 0,
  maxDailyExportsPerNetwork: 30,
  updatedAt: '2026-12-03T08:00:00.000Z',
};

const FREE_POLICY = {
  plan: 'free' as const,
  maxDailySocialExports: 5,
  maxActiveStageBlocks: 3,
  maxCarouselSlides: 10,
  maxUploadBytes: 5_242_880,
  maxDailyExportsPerNetwork: 15,
  updatedAt: '2026-12-03T08:00:00.000Z',
};

describe('adminOpsViewPolicy (E5-S1-T3b, DC §5 S9, SPEC-019)', () => {
  it('cho phép chỉnh sửa gói guest theo đúng seed D1 thật (3, 0, 10, 0, 30) và khớp biên UpdateQuotaPolicyBodySchema', () => {
    const guestDraft = createQuotaPolicyDraft(GUEST_SEED_POLICY);
    expect(validateQuotaPolicyDraft(guestDraft, GUEST_SEED_POLICY)).toEqual({
      valid: true,
      hasChanges: false,
      patch: {},
      invalidFields: [],
    });

    // Sửa guest.maxDailySocialExports từ 3 -> 2 trong khi giữ 0 blocks & 0 uploadBytes phải hợp lệ:
    expect(
      validateQuotaPolicyDraft({ ...guestDraft, maxDailySocialExports: '2' }, GUEST_SEED_POLICY),
    ).toEqual({
      valid: true,
      hasChanges: true,
      patch: { maxDailySocialExports: 2 },
      invalidFields: [],
    });

    // Hỗ trợ kill-switch 0 và trần cao hợp lệ (10_000 / 100_000):
    expect(
      validateQuotaPolicyDraft(
        { ...guestDraft, maxDailySocialExports: '0', maxDailyExportsPerNetwork: '100000' },
        GUEST_SEED_POLICY,
      ),
    ).toEqual({
      valid: true,
      hasChanges: true,
      patch: { maxDailySocialExports: 0, maxDailyExportsPerNetwork: 100_000 },
      invalidFields: [],
    });

    const baseFree = createQuotaPolicyDraft(FREE_POLICY);
    const outOfRange = validateQuotaPolicyDraft(
      { ...baseFree, maxCarouselSlides: '11', maxDailySocialExports: '10001' },
      FREE_POLICY,
    );
    expect(outOfRange.valid).toBe(false);
    expect(outOfRange.invalidFields).toEqual(['maxDailySocialExports', 'maxCarouselSlides']);
  });

  it('kiểm điều kiện bật Suspend Account và Revoke Handle chính xác theo trạng thái đối tượng', () => {
    expect(canSuspendReportAccount({ targetOwnerId: 'usr_1', targetOwnerAccountStatus: 'active' })).toBe(
      true,
    );
    expect(canSuspendReportAccount({ targetOwnerId: 'usr_1', targetOwnerAccountStatus: 'suspended' })).toBe(
      false,
    );
    expect(canSuspendReportAccount({ targetOwnerId: null, targetOwnerAccountStatus: null })).toBe(false);

    expect(canRevokeReportHandle({ targetType: 'stage_profile', targetLabel: 'nike-clone' })).toBe(true);
    expect(canRevokeReportHandle({ targetType: 'stage_profile', targetLabel: 'revoked-ab12cd34' })).toBe(
      false,
    );
    expect(canRevokeReportHandle({ targetType: 'scene', targetLabel: 'My Scene' })).toBe(false);
  });

  it('định dạng tỷ lệ phần trăm [0, 1], nguồn đăng ký và nhận diện trạng thái phễu rỗng', () => {
    expect(formatPercentRatio(0)).toBe('0.0%');
    expect(formatPercentRatio(0.4256)).toBe('42.6%');
    expect(formatPercentRatio(1.5)).toBe('100.0%');
    expect(formatPercentRatio(-0.2)).toBe('0.0%');

    expect(formatSignupSourcesSummary({ remix: 2, direct: 5, zero: 0 })).toBe('direct: 5 · remix: 2');
    expect(formatSignupSourcesSummary({})).toBe('—');

    expect(isWeeklyFunnelEmpty({ totalEvents: 0, weeks: [{ totalSignups: 0 }] })).toBe(true);
    expect(isWeeklyFunnelEmpty({ totalEvents: 0, weeks: [{ totalSignups: 1 }] })).toBe(false);
  });
});
