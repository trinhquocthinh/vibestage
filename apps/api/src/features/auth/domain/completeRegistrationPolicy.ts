type RegistrationEligibilityDecision = 'allow_create' | 'allow_existing' | 'deny_suspended' | 'deny_terms';
type DraftPromotionDecision = 'promote_draft' | 'skip_pro_warning';

const SIGNUP_SOURCE_RE = /^[a-z0-9_-]{1,32}$/u;

// Chuẩn hóa ref đầu phiên đo lường sang giá trị signup_source hợp lệ (SPEC-017, BR-050).
export function normalizeSignupSource(rawRef: string | null | undefined): string | null {
  if (typeof rawRef !== 'string') {
    return null;
  }
  const normalized = rawRef.trim().toLowerCase();
  return SIGNUP_SOURCE_RE.test(normalized) ? normalized : null;
}

// Quyết định điều kiện tạo tài khoản: chặn danh tính/suspended, bắt buộc acceptedTerms rồi mới cho phép tài khoản active (SPEC-003, BR-042, BR-052).
export function evaluateRegistrationEligibility(input: {
  readonly acceptedTerms: boolean;
  readonly isIdentityBlocked: boolean;
  readonly existingAccountStatus: 'active' | 'suspended' | null;
}): RegistrationEligibilityDecision {
  if (input.isIdentityBlocked || input.existingAccountStatus === 'suspended') {
    return 'deny_suspended';
  }
  if (!input.acceptedTerms) {
    return 'deny_terms';
  }
  if (input.existingAccountStatus === 'active') {
    return 'allow_existing';
  }
  return 'allow_create';
}

// Đánh giá chuyển giao transientDraft theo hạng gói: mẫu pro khi gói free trả cảnh báo không chặn đăng ký (TC-008).
export function evaluateDraftPromotionTier(
  presetTier: 'free' | 'pro',
  userPlan: 'free' | 'pro',
): DraftPromotionDecision {
  return presetTier === 'pro' && userPlan !== 'pro' ? 'skip_pro_warning' : 'promote_draft';
}

// Chuẩn hóa tiêu đề cho bản nháp Scene được chuyển giao từ phiên guest.
export function resolvePromotedSceneTitle(rawTitle: string | undefined, fallbackPresetName: string): string {
  const trimmed = rawTitle?.trim() ?? '';
  return (trimmed.length > 0 ? trimmed : fallbackPresetName).slice(0, 100);
}
