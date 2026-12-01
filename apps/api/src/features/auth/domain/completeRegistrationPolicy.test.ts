import { describe, expect, it } from 'vitest';
import {
  evaluateDraftPromotionTier,
  evaluateRegistrationEligibility,
  normalizeSignupSource,
  resolvePromotedSceneTitle,
} from './completeRegistrationPolicy.js';

describe('completeRegistrationPolicy (E3-S1-T2a, SPEC-003, SPEC-017)', () => {
  it('chuẩn hóa signup_source từ ref hợp lệ và loại bỏ chuỗi quá dài hoặc ký tự lạ', () => {
    expect(normalizeSignupSource('  Remix ')).toBe('remix');
    expect(normalizeSignupSource('waitlist_g0-1')).toBe('waitlist_g0-1');
    expect(normalizeSignupSource(null)).toBeNull();
    expect(normalizeSignupSource('')).toBeNull();
    expect(normalizeSignupSource('bad ref!')).toBeNull();
    expect(normalizeSignupSource('a'.repeat(33))).toBeNull();
  });

  it('quyết định điều kiện đăng ký ưu tiên chặn danh tính/suspended trước khi kiểm acceptedTerms', () => {
    expect(
      evaluateRegistrationEligibility({
        acceptedTerms: true,
        isIdentityBlocked: true,
        existingAccountStatus: null,
      }),
    ).toBe('deny_suspended');
    expect(
      evaluateRegistrationEligibility({
        acceptedTerms: false,
        isIdentityBlocked: false,
        existingAccountStatus: 'suspended',
      }),
    ).toBe('deny_suspended');
    expect(
      evaluateRegistrationEligibility({
        acceptedTerms: false,
        isIdentityBlocked: false,
        existingAccountStatus: 'active',
      }),
    ).toBe('deny_terms');
    expect(
      evaluateRegistrationEligibility({
        acceptedTerms: true,
        isIdentityBlocked: false,
        existingAccountStatus: 'active',
      }),
    ).toBe('allow_existing');
    expect(
      evaluateRegistrationEligibility({
        acceptedTerms: false,
        isIdentityBlocked: false,
        existingAccountStatus: null,
      }),
    ).toBe('deny_terms');
    expect(
      evaluateRegistrationEligibility({
        acceptedTerms: true,
        isIdentityBlocked: false,
        existingAccountStatus: null,
      }),
    ).toBe('allow_create');
  });

  it('kiểm tra hạng mẫu khi chuyển giao transientDraft và chọn tiêu đề cảnh an toàn', () => {
    expect(evaluateDraftPromotionTier('free', 'free')).toBe('promote_draft');
    expect(evaluateDraftPromotionTier('pro', 'free')).toBe('skip_pro_warning');
    expect(evaluateDraftPromotionTier('pro', 'pro')).toBe('promote_draft');
    expect(resolvePromotedSceneTitle('  Custom Title  ', '3D Glass Tilt Card')).toBe('Custom Title');
    expect(resolvePromotedSceneTitle('   ', '3D Glass Tilt Card')).toBe('3D Glass Tilt Card');
  });
});
