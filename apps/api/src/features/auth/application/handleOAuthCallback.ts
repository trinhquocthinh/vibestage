import { type OAuthProvider } from '@vibestage/contracts';
import { generateRandomHexToken, hashSessionToken } from '@api/shared/auth/hashSessionToken.js';
import { sha256Hex, signSignedToken, verifySignedToken } from '@api/shared/utils/crypto/hmacSign.js';
import {
  evaluateCallbackAccountAccess,
  normalizeRedirectAfterLogin,
  PENDING_OAUTH_TTL_MS,
  SESSION_TTL_MS,
} from '../domain/oauthCallbackPolicy.js';
import type {
  OAuthProviderGatewayPort,
  SessionRepositoryPort,
  VerifiedOAuthProfile,
} from './ports/authPorts.js';
import { OAUTH_PKCE_STATE_TOKEN_TAG } from './startOAuthLogin.js';

const PENDING_OAUTH_TOKEN_TAG = 'vibestage:pending-oauth:v1';

export interface HandleOAuthCallbackInput {
  readonly provider: OAuthProvider;
  readonly code?: string | undefined;
  readonly state?: string | undefined;
  readonly error?: string | undefined;
  readonly rawStateCookie: string | null;
  readonly sessionSecret: string;
}

export interface HandleOAuthCallbackDeps {
  readonly gateway: OAuthProviderGatewayPort;
  readonly sessionRepository: SessionRepositoryPort;
  readonly now?: () => number;
  readonly generateRawSessionToken?: () => string;
}

export type HandleOAuthCallbackOutput =
  | { readonly kind: 'redirect_error'; readonly redirectPath: string }
  | {
      readonly kind: 'authenticated';
      readonly redirectPath: string;
      readonly rawSessionToken: string;
    }
  | {
      readonly kind: 'pending_terms';
      readonly redirectPath: string;
      readonly pendingCookieValue: string;
    };

interface VerifiedStatePayload {
  readonly provider: OAuthProvider;
  readonly state: string;
  readonly codeVerifier: string;
  readonly redirectAfterLogin: string;
}

async function verifyPkceStateCookie(
  input: HandleOAuthCallbackInput,
  nowMs: number,
): Promise<VerifiedStatePayload | null> {
  if (!input.code || !input.state || !input.rawStateCookie) {
    return null;
  }
  const verifiedJson = await verifySignedToken(
    input.sessionSecret,
    OAUTH_PKCE_STATE_TOKEN_TAG,
    input.rawStateCookie,
  );
  if (!verifiedJson) {
    return null;
  }
  try {
    const parsed = JSON.parse(verifiedJson) as Record<string, unknown>;
    if (
      parsed.provider !== input.provider ||
      parsed.state !== input.state ||
      typeof parsed.codeVerifier !== 'string' ||
      parsed.codeVerifier.length === 0 ||
      typeof parsed.expiresAtMs !== 'number' ||
      parsed.expiresAtMs <= nowMs
    ) {
      return null;
    }
    const safeRedirect = normalizeRedirectAfterLogin(
      typeof parsed.redirectAfterLogin === 'string' ? parsed.redirectAfterLogin : undefined,
    );
    if (safeRedirect === null) {
      return null;
    }
    return {
      provider: input.provider,
      state: input.state,
      codeVerifier: parsed.codeVerifier,
      redirectAfterLogin: safeRedirect,
    };
  } catch {
    return null;
  }
}

async function issuePendingTermsOutput(
  profile: VerifiedOAuthProfile,
  redirectAfterLogin: string,
  sessionSecret: string,
  nowMs: number,
): Promise<HandleOAuthCallbackOutput> {
  const pendingPayload = JSON.stringify({
    provider: profile.provider,
    providerSubject: profile.providerSubject,
    email: profile.email.trim().toLowerCase(),
    displayName: profile.displayName,
    avatarUrl: profile.avatarUrl,
    redirectAfterLogin,
    expiresAtMs: nowMs + PENDING_OAUTH_TTL_MS,
  });
  const pendingCookieValue = await signSignedToken(sessionSecret, PENDING_OAUTH_TOKEN_TAG, pendingPayload);
  const redirectPath =
    redirectAfterLogin === '/'
      ? '/onboarding/terms'
      : `/onboarding/terms?next=${encodeURIComponent(redirectAfterLogin)}`;
  return { kind: 'pending_terms', redirectPath, pendingCookieValue };
}

async function issueActiveUserSession(input: {
  readonly userId: string;
  readonly linkedByIdentity: boolean;
  readonly provider: OAuthProvider;
  readonly providerSubject: string;
  readonly redirectAfterLogin: string;
  readonly nowMs: number;
  readonly deps: HandleOAuthCallbackDeps;
}): Promise<HandleOAuthCallbackOutput> {
  const nowIso = new Date(input.nowMs).toISOString();
  if (!input.linkedByIdentity) {
    await input.deps.sessionRepository.linkOAuthIdentity({
      userId: input.userId,
      provider: input.provider,
      providerSubject: input.providerSubject,
      nowIso,
    });
  }
  const rawSessionToken = input.deps.generateRawSessionToken
    ? input.deps.generateRawSessionToken()
    : generateRandomHexToken();
  const tokenHash = await hashSessionToken(rawSessionToken);
  await input.deps.sessionRepository.createSession({
    userId: input.userId,
    tokenHash,
    expiresAtIso: new Date(input.nowMs + SESSION_TTL_MS).toISOString(),
    nowIso,
  });
  return {
    kind: 'authenticated',
    redirectPath: input.redirectAfterLogin,
    rawSessionToken,
  };
}

// Xử lý callback OAuth PKCE: xác minh state, đổi code lấy email xác minh, kiểm chặn và cấp phiên D1 hoặc pending cookie.
export async function handleOAuthCallback(
  input: HandleOAuthCallbackInput,
  deps: HandleOAuthCallbackDeps,
): Promise<HandleOAuthCallbackOutput> {
  if (input.error) {
    return { kind: 'redirect_error', redirectPath: '/login?error=oauth_cancelled' };
  }

  const nowMs = deps.now ? deps.now() : Date.now();
  const statePayload = await verifyPkceStateCookie(input, nowMs);
  if (!statePayload || !input.code) {
    return { kind: 'redirect_error', redirectPath: '/login?error=ERR_BAD_REQUEST' };
  }

  let profile: VerifiedOAuthProfile;
  try {
    profile = await deps.gateway.exchangeCodeForProfile({
      provider: input.provider,
      code: input.code,
      codeVerifier: statePayload.codeVerifier,
    });
  } catch {
    return { kind: 'redirect_error', redirectPath: '/login?error=ERR_BAD_REQUEST' };
  }

  const subjectHash = await sha256Hex(profile.providerSubject.trim());
  const isBlocked = await deps.sessionRepository.isIdentityBlocked(input.provider, subjectHash);
  const byIdentity = await deps.sessionRepository.findIdentityAccount(
    input.provider,
    profile.providerSubject,
  );
  const normalizedEmail = profile.email.trim().toLowerCase();
  const existing = byIdentity ?? (await deps.sessionRepository.findUserByVerifiedEmail(normalizedEmail));

  const decision = evaluateCallbackAccountAccess({
    isIdentityBlocked: isBlocked,
    existingAccountStatus: existing?.accountStatus ?? null,
  });

  if (decision === 'deny_suspended') {
    return { kind: 'redirect_error', redirectPath: '/login?error=ERR_ACCOUNT_SUSPENDED' };
  }
  if (decision === 'require_terms_onboarding' || !existing) {
    return issuePendingTermsOutput(profile, statePayload.redirectAfterLogin, input.sessionSecret, nowMs);
  }

  return issueActiveUserSession({
    userId: existing.userId,
    linkedByIdentity: byIdentity !== null,
    provider: input.provider,
    providerSubject: profile.providerSubject,
    redirectAfterLogin: statePayload.redirectAfterLogin,
    nowMs,
    deps,
  });
}
