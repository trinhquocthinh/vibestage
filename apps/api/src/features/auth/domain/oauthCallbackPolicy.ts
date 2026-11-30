export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
export const PENDING_OAUTH_TTL_MS = 15 * 60 * 1000;

type CallbackAccountAccessDecision = 'allow_existing' | 'require_terms_onboarding' | 'deny_suspended';

// Chuẩn hóa đường dẫn nội bộ sau đăng nhập, chặn open-redirect (scheme, //, /\, ký tự điều khiển).
export function normalizeRedirectAfterLogin(raw: string | undefined): string | null {
  if (raw === undefined || raw === '') {
    return '/';
  }
  if (raw.length > 256 || !raw.startsWith('/')) {
    return null;
  }
  if (raw.startsWith('//') || raw.startsWith('/\\')) {
    return null;
  }
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return null;
    }
  }
  const queryIdx = raw.indexOf('?');
  const hashIdx = raw.indexOf('#');
  const cutIdx = queryIdx === -1 ? hashIdx : hashIdx === -1 ? queryIdx : Math.min(queryIdx, hashIdx);
  const pathOnly = cutIdx === -1 ? raw : raw.slice(0, cutIdx);
  if (pathOnly.includes(':')) {
    return null;
  }
  return raw;
}

// Quyết định luồng xử lý tại OAuth callback theo danh tính bị chặn và trạng thái tài khoản (BR-052).
export function evaluateCallbackAccountAccess(input: {
  readonly isIdentityBlocked: boolean;
  readonly existingAccountStatus: 'active' | 'suspended' | null;
}): CallbackAccountAccessDecision {
  if (input.isIdentityBlocked || input.existingAccountStatus === 'suspended') {
    return 'deny_suspended';
  }
  if (input.existingAccountStatus === 'active') {
    return 'allow_existing';
  }
  return 'require_terms_onboarding';
}
