import { OAUTH_PROVIDER, type OAuthProvider } from '@vibestage/contracts';
import { verifySignedToken } from '@api/shared/utils/crypto/hmacSign.js';
import { normalizeRedirectAfterLogin } from '../domain/oauthCallbackPolicy.js';

export const PENDING_OAUTH_TOKEN_TAG = 'vibestage:pending-oauth:v1';

export interface VerifiedPendingOAuthPayload {
  readonly provider: OAuthProvider;
  readonly providerSubject: string;
  readonly email: string;
  readonly displayName: string;
  readonly avatarUrl: string | null;
  readonly redirectAfterLogin: string;
}

function isOAuthProvider(value: unknown): value is OAuthProvider {
  return value === OAUTH_PROVIDER.GITHUB || value === OAUTH_PROVIDER.GOOGLE;
}

// Xác minh chữ ký HMAC, hạn expiresAtMs và redirectAfterLogin an toàn cho cookie OAuth có thời hạn.
export async function verifyExpiringSignedCookie(
  rawCookie: string | null,
  sessionSecret: string,
  tokenTag: string,
  nowMs: number,
): Promise<{ readonly parsed: Record<string, unknown>; readonly redirectAfterLogin: string } | null> {
  if (!rawCookie) {
    return null;
  }
  const json = await verifySignedToken(sessionSecret, tokenTag, rawCookie);
  if (!json) {
    return null;
  }
  try {
    const parsed = JSON.parse(json) as Record<string, unknown>;
    if (typeof parsed.expiresAtMs !== 'number' || parsed.expiresAtMs <= nowMs) {
      return null;
    }
    const redirectAfterLogin = normalizeRedirectAfterLogin(
      typeof parsed.redirectAfterLogin === 'string' ? parsed.redirectAfterLogin : undefined,
    );
    if (redirectAfterLogin === null) {
      return null;
    }
    return { parsed, redirectAfterLogin };
  } catch {
    return null;
  }
}

// Giải mã và xác minh cookie tạm vs_pending_oauth.
export async function verifyPendingOAuthCookie(
  rawPendingCookie: string | null,
  sessionSecret: string,
  nowMs: number,
): Promise<VerifiedPendingOAuthPayload | null> {
  const verified = await verifyExpiringSignedCookie(
    rawPendingCookie,
    sessionSecret,
    PENDING_OAUTH_TOKEN_TAG,
    nowMs,
  );
  if (!verified) {
    return null;
  }
  const { parsed, redirectAfterLogin } = verified;
  if (
    !isOAuthProvider(parsed.provider) ||
    typeof parsed.providerSubject !== 'string' ||
    parsed.providerSubject.length === 0 ||
    typeof parsed.email !== 'string' ||
    parsed.email.length === 0 ||
    typeof parsed.displayName !== 'string' ||
    parsed.displayName.length === 0
  ) {
    return null;
  }
  return {
    provider: parsed.provider,
    providerSubject: parsed.providerSubject,
    email: parsed.email.trim().toLowerCase(),
    displayName: parsed.displayName,
    avatarUrl: typeof parsed.avatarUrl === 'string' && parsed.avatarUrl.length > 0 ? parsed.avatarUrl : null,
    redirectAfterLogin,
  };
}
