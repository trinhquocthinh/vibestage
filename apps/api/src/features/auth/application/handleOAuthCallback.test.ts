import { OAUTH_PROVIDER } from '@vibestage/contracts';
import { describe, expect, it, vi } from 'vitest';
import { hashSessionToken } from '@api/shared/auth/hashSessionToken.js';
import { sha256Hex, signSignedToken, verifySignedToken } from '@api/shared/utils/crypto/hmacSign.js';
import { handleOAuthCallback } from './handleOAuthCallback.js';
import type { OAuthProviderGatewayPort, SessionRepositoryPort } from './ports/authPorts.js';

const SECRET = 'test-session-secret-0123456789abcdef';
const NOW_MS = 1_764_500_000_000;

async function makeSignedStateCookie(overrides: Record<string, unknown> = {}): Promise<string> {
  return signSignedToken(
    SECRET,
    'vibestage:oauth-pkce:v1',
    JSON.stringify({
      provider: 'github',
      state: 'state_123',
      codeVerifier: 'verifier_123',
      redirectAfterLogin: '/studio/preset_3d_tilt',
      expiresAtMs: NOW_MS + 60_000,
      ...overrides,
    }),
  );
}

function makeRepo(overrides: Partial<SessionRepositoryPort> = {}): SessionRepositoryPort {
  return {
    isIdentityBlocked: vi.fn().mockResolvedValue(false),
    findIdentityAccount: vi.fn().mockResolvedValue(null),
    findUserByVerifiedEmail: vi.fn().mockResolvedValue(null),
    linkOAuthIdentity: vi.fn().mockResolvedValue(undefined),
    createSession: vi.fn().mockResolvedValue(undefined),
    deleteActiveSessionByTokenHash: vi.fn().mockResolvedValue(true),
    ...overrides,
  };
}

function makeGateway(): OAuthProviderGatewayPort {
  return {
    generatePkcePair: () => ({ state: 'state_123', codeVerifier: 'verifier_123' }),
    createAuthorizationUrl: () => 'https://oauth.example/authorize',
    exchangeCodeForProfile: vi.fn().mockResolvedValue({
      provider: OAUTH_PROVIDER.GITHUB,
      providerSubject: 'gh_42',
      email: 'Designer@Example.com',
      displayName: 'Minh Designer',
      avatarUrl: 'https://avatars.example/42.png',
    }),
  };
}

describe('handleOAuthCallback (E3-S1-T1)', () => {
  it('chuyển hướng lỗi về /login khi người dùng hủy cấp quyền hoặc state cookie không khớp', async () => {
    const cancelled = await handleOAuthCallback(
      {
        provider: OAUTH_PROVIDER.GITHUB,
        error: 'access_denied',
        rawStateCookie: await makeSignedStateCookie(),
        sessionSecret: SECRET,
      },
      { gateway: makeGateway(), sessionRepository: makeRepo(), now: () => NOW_MS },
    );
    expect(cancelled).toEqual({ kind: 'redirect_error', redirectPath: '/login?error=oauth_cancelled' });

    const mismatch = await handleOAuthCallback(
      {
        provider: OAUTH_PROVIDER.GITHUB,
        code: 'code_1',
        state: 'wrong_state',
        rawStateCookie: await makeSignedStateCookie(),
        sessionSecret: SECRET,
      },
      { gateway: makeGateway(), sessionRepository: makeRepo(), now: () => NOW_MS },
    );
    expect(mismatch).toEqual({ kind: 'redirect_error', redirectPath: '/login?error=ERR_BAD_REQUEST' });
  });

  it('tạo phiên SHA-256 trên D1 cho tài khoản active hiện hữu và tự liên kết oauth_identities theo email', async () => {
    const repo = makeRepo({
      findUserByVerifiedEmail: vi.fn().mockResolvedValue({ userId: 'usr_1', accountStatus: 'active' }),
    });
    const rawToken = 'ab'.repeat(32);

    const out = await handleOAuthCallback(
      {
        provider: OAUTH_PROVIDER.GITHUB,
        code: 'code_1',
        state: 'state_123',
        rawStateCookie: await makeSignedStateCookie(),
        sessionSecret: SECRET,
      },
      {
        gateway: makeGateway(),
        sessionRepository: repo,
        now: () => NOW_MS,
        generateRawSessionToken: () => rawToken,
      },
    );

    expect(out).toEqual({
      kind: 'authenticated',
      redirectPath: '/studio/preset_3d_tilt',
      rawSessionToken: rawToken,
    });
    expect(repo.linkOAuthIdentity).toHaveBeenCalledWith({
      userId: 'usr_1',
      provider: 'github',
      providerSubject: 'gh_42',
      nowIso: new Date(NOW_MS).toISOString(),
    });
    expect(repo.createSession).toHaveBeenCalledWith({
      userId: 'usr_1',
      tokenHash: await hashSessionToken(rawToken),
      expiresAtIso: new Date(NOW_MS + 30 * 24 * 60 * 60 * 1000).toISOString(),
      nowIso: new Date(NOW_MS).toISOString(),
    });
  });

  it('trả pending_terms kèm cookie đã ký khi là người dùng mới chưa đồng ý điều khoản', async () => {
    const out = await handleOAuthCallback(
      {
        provider: OAUTH_PROVIDER.GITHUB,
        code: 'code_1',
        state: 'state_123',
        rawStateCookie: await makeSignedStateCookie(),
        sessionSecret: SECRET,
      },
      { gateway: makeGateway(), sessionRepository: makeRepo(), now: () => NOW_MS },
    );

    expect(out.kind).toBe('pending_terms');
    if (out.kind !== 'pending_terms') {
      return;
    }
    expect(out.redirectPath).toBe('/onboarding/terms?next=%2Fstudio%2Fpreset_3d_tilt');
    const verified = await verifySignedToken(SECRET, 'vibestage:pending-oauth:v1', out.pendingCookieValue);
    expect(JSON.parse(verified!)).toMatchObject({
      provider: 'github',
      providerSubject: 'gh_42',
      email: 'designer@example.com',
      redirectAfterLogin: '/studio/preset_3d_tilt',
    });
  });

  it('chặn danh tính thuộc blocked_identities hoặc tài khoản suspended', async () => {
    const blockedRepo = makeRepo({
      isIdentityBlocked: vi.fn().mockResolvedValue(true),
    });
    const blockedOut = await handleOAuthCallback(
      {
        provider: OAUTH_PROVIDER.GITHUB,
        code: 'code_1',
        state: 'state_123',
        rawStateCookie: await makeSignedStateCookie(),
        sessionSecret: SECRET,
      },
      { gateway: makeGateway(), sessionRepository: blockedRepo, now: () => NOW_MS },
    );

    expect(blockedRepo.isIdentityBlocked).toHaveBeenCalledWith('github', await sha256Hex('gh_42'));
    expect(blockedOut).toEqual({
      kind: 'redirect_error',
      redirectPath: '/login?error=ERR_ACCOUNT_SUSPENDED',
    });
  });
});
