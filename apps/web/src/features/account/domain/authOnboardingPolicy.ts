// Luật miền thuần cho luồng đăng nhập OAuth PKCE & xác nhận điều khoản S7 (SPEC-003, DC §5 S7, BR-042).
import type { StoredTransientSceneDraft } from '@web/shared/auth/browserDraftStorage.js';

const TRANSIENT_DRAFT_TTL_MS = 24 * 60 * 60 * 1000;
const URL_SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/u;

export type ParsedTransientSceneDraft = StoredTransientSceneDraft;

export interface AuthErrorBanner {
  readonly code: string;
  readonly message: string;
}

function isPlainPrimitiveMap(raw: unknown): raw is Readonly<Record<string, string | number | boolean>> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > 64) return false;
  return entries.every(
    ([, val]) => typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean',
  );
}

// Kiểm tra và giải mã bản nháp khách tạm trong sessionStorage theo TTL 24 giờ và kiểu tham số nguyên thủy.
export function parseTransientDraftPayload(
  rawJson: string | null,
  nowMs = Date.now(),
): ParsedTransientSceneDraft | null {
  if (!rawJson) return null;
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    if (
      typeof parsed.presetId !== 'string' ||
      parsed.presetId.trim().length === 0 ||
      typeof parsed.presetSlug !== 'string' ||
      parsed.presetSlug.trim().length === 0 ||
      typeof parsed.presetName !== 'string' ||
      parsed.presetName.trim().length === 0 ||
      (parsed.presetTier !== 'free' && parsed.presetTier !== 'pro') ||
      typeof parsed.title !== 'string' ||
      typeof parsed.savedAtMs !== 'number' ||
      nowMs - parsed.savedAtMs > TRANSIENT_DRAFT_TTL_MS ||
      !isPlainPrimitiveMap(parsed.parameters)
    ) {
      return null;
    }
    return {
      presetId: parsed.presetId,
      presetSlug: parsed.presetSlug,
      presetName: parsed.presetName,
      presetTier: parsed.presetTier,
      title: parsed.title,
      parameters: parsed.parameters,
      savedAtMs: parsed.savedAtMs,
    };
  } catch {
    return null;
  }
}

// Ánh xạ mã lỗi OAuth/đăng ký thành thông điệp ngắn gọn giúp người dùng thử lại mà không mất bản nháp.
export function resolveAuthErrorBanner(
  rawErrorCode: string | null | undefined,
  fallbackMessage?: string,
): AuthErrorBanner | null {
  const code = rawErrorCode?.trim() ?? '';
  if (!code) return null;
  if (code === 'oauth_cancelled') {
    return {
      code,
      message: 'Sign-in was cancelled before finishing. Your scene draft is still safe below.',
    };
  }
  if (code === 'ERR_ACCOUNT_SUSPENDED') {
    return {
      code,
      message: 'This account or OAuth identity has been suspended for policy violations.',
    };
  }
  if (code === 'ERR_TERMS_NOT_ACCEPTED') {
    return {
      code,
      message: 'Please accept the Terms of Service and Privacy Policy to continue.',
    };
  }
  if (code === 'ERR_INVALID_SCENE_PARAMETER') {
    return {
      code,
      message: 'Saved draft parameters are outside valid preset bounds. Adjust them in Studio and retry.',
    };
  }
  if (code === 'ERR_BAD_REQUEST') {
    return {
      code,
      message:
        fallbackMessage ?? 'The authentication session expired or could not be verified. Please retry.',
    };
  }
  return {
    code,
    message: fallbackMessage ?? 'Unable to complete authentication right now. Please try again.',
  };
}

function stripAsciiControlChars(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) out += raw[i];
  }
  return out;
}

// Chuẩn hóa đường dẫn quay lại Studio sau OAuth: chặn open-redirect (//, /\, scheme) và vòng lặp /login|/onboarding.
export function resolvePostAuthStudioPath(
  rawNext: string | null | undefined,
  fallbackPresetSlug?: string | null,
): string {
  const fallback =
    fallbackPresetSlug && fallbackPresetSlug.trim().length > 0
      ? `/studio/${encodeURIComponent(fallbackPresetSlug.trim())}`
      : '/studio';

  const trimmed = stripAsciiControlChars(rawNext ?? '').trim();
  if (
    trimmed.length === 0 ||
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('/\\') ||
    trimmed.startsWith('\\') ||
    URL_SCHEME_RE.test(trimmed)
  ) {
    return fallback;
  }
  if (trimmed === '/login' || trimmed.startsWith('/login/') || trimmed.startsWith('/login?')) {
    return fallback;
  }
  if (trimmed.startsWith('/onboarding/terms')) {
    return fallback;
  }
  return trimmed;
}

// Tránh vòng lặp khi khách chưa đăng nhập bấm "← Back to Studio" trên /login nếu đích sau đăng nhập là trang bảo vệ.
export function resolveGuestBackToStudioPath(redirectPath: string): string {
  const isProtected =
    redirectPath === '/settings' ||
    redirectPath.startsWith('/settings?') ||
    redirectPath.startsWith('/settings/') ||
    redirectPath === '/builder' ||
    redirectPath.startsWith('/builder?') ||
    redirectPath.startsWith('/builder/');
  return isProtected ? '/studio' : redirectPath;
}

// Chỉ cho phép URL ủy quyền OAuth dùng HTTPS hoặc HTTP cục bộ (chặn javascript:/data: DOM-XSS).
export function isSafeOAuthAuthorizeUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:') return true;
    return (
      parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    );
  } catch {
    return false;
  }
}
