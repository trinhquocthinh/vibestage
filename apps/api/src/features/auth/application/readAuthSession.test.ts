import { OAUTH_PROVIDER } from '@vibestage/contracts';
import { describe, expect, it, vi } from 'vitest';
import { hashSessionToken } from '@api/shared/auth/hashSessionToken.js';
import { signSignedToken } from '@api/shared/utils/crypto/hmacSign.js';
import type { RegistrationRepositoryPort, SessionRepositoryPort } from './ports/authPorts.js';
import { readAuthSession } from './readAuthSession.js';
import { PENDING_OAUTH_TOKEN_TAG } from './verifyPendingOAuthCookie.js';

const SECRET = 'test-session-secret-0123456789abcdef';
const NOW_MS = 1_764_500_000_000;

function makeRepos() {
  const sessionRepository: SessionRepositoryPort = {
    isIdentityBlocked: vi.fn().mockResolvedValue(false),
    findIdentityAccount: vi.fn().mockResolvedValue(null),
    findUserByVerifiedEmail: vi.fn().mockResolvedValue(null),
    linkOAuthIdentity: vi.fn(),
    createSession: vi.fn(),
    deleteActiveSessionByTokenHash: vi.fn(),
  };
  const registrationRepository: RegistrationRepositoryPort = {
    findFirstMeasurementRef: vi.fn(),
    findUserProfileById: vi.fn(),
    findSessionUserProfile: vi.fn().mockResolvedValue(null),
    createAccountWithSessionAtomically: vi.fn(),
  };
  return { sessionRepository, registrationRepository, now: () => NOW_MS };
}

describe('readAuthSession (E3-S1-T2a)', () => {
  it('trả authenticated=true khi cookie vs_session hợp lệ và không lộ pendingRegistration', async () => {
    const deps = makeRepos();
    const user = {
      id: 'usr_1',
      email: 'minh@studio.example',
      displayName: 'Minh',
      avatarUrl: null,
      subscriptionPlan: 'free' as const,
      preferredLocale: 'en' as const,
      createdAt: '2026-11-30T00:00:00.000Z',
    };
    deps.registrationRepository.findSessionUserProfile = vi.fn().mockResolvedValue(user);

    const out = await readAuthSession(
      { rawSessionToken: 'raw_tok', rawPendingCookie: null, sessionSecret: SECRET },
      deps,
    );
    expect(deps.registrationRepository.findSessionUserProfile).toHaveBeenCalledWith(
      await hashSessionToken('raw_tok'),
      new Date(NOW_MS),
    );
    expect(out).toEqual({ authenticated: true, user, pendingRegistration: null });
  });

  it('trả proIntentRecorded=true khi người dùng đã từng ghi nhận pro_intent_clicked (F-28)', async () => {
    const deps = makeRepos();
    const user = {
      id: 'usr_pro_intent',
      email: 'minh@studio.example',
      displayName: 'Minh',
      avatarUrl: null,
      subscriptionPlan: 'free' as const,
      preferredLocale: 'en' as const,
      createdAt: '2026-11-30T00:00:00.000Z',
    };
    deps.registrationRepository.findSessionUserProfile = vi.fn().mockResolvedValue(user);
    deps.registrationRepository.hasProIntentClick = vi.fn().mockResolvedValue(true);

    const out = await readAuthSession(
      { rawSessionToken: 'raw_tok', rawPendingCookie: null, sessionSecret: SECRET },
      deps,
    );
    expect(deps.registrationRepository.hasProIntentClick).toHaveBeenCalledWith('usr_pro_intent');
    expect(out).toEqual({ authenticated: true, user, pendingRegistration: null, proIntentRecorded: true });
  });

  it('trả pendingRegistration khi chưa đăng nhập nhưng giữ cookie vs_pending_oauth hợp lệ không bị chặn', async () => {
    const deps = makeRepos();
    const pendingCookie = await signSignedToken(
      SECRET,
      PENDING_OAUTH_TOKEN_TAG,
      JSON.stringify({
        provider: OAUTH_PROVIDER.GOOGLE,
        providerSubject: 'gg_9',
        email: 'minh@studio.example',
        displayName: 'Minh',
        avatarUrl: null,
        redirectAfterLogin: '/studio/preset_3d_tilt',
        expiresAtMs: NOW_MS + 60_000,
      }),
    );

    const out = await readAuthSession(
      { rawSessionToken: null, rawPendingCookie: pendingCookie, sessionSecret: SECRET },
      deps,
    );
    expect(out).toEqual({
      authenticated: false,
      user: null,
      pendingRegistration: {
        provider: 'google',
        email: 'minh@studio.example',
        displayName: 'Minh',
        avatarUrl: null,
        redirectAfterLogin: '/studio/preset_3d_tilt',
      },
    });
  });

  it('ẩn pendingRegistration khi danh tính bị chặn hoặc tài khoản đã bị suspended', async () => {
    const blockedDeps = makeRepos();
    blockedDeps.sessionRepository.isIdentityBlocked = vi.fn().mockResolvedValue(true);
    const pendingCookie = await signSignedToken(
      SECRET,
      PENDING_OAUTH_TOKEN_TAG,
      JSON.stringify({
        provider: OAUTH_PROVIDER.GOOGLE,
        providerSubject: 'gg_9',
        email: 'minh@studio.example',
        displayName: 'Minh',
        avatarUrl: null,
        redirectAfterLogin: '/studio/preset_3d_tilt',
        expiresAtMs: NOW_MS + 60_000,
      }),
    );
    expect(
      await readAuthSession(
        { rawSessionToken: null, rawPendingCookie: pendingCookie, sessionSecret: SECRET },
        blockedDeps,
      ),
    ).toEqual({ authenticated: false, user: null, pendingRegistration: null });

    const suspendedDeps = makeRepos();
    suspendedDeps.sessionRepository.findUserByVerifiedEmail = vi
      .fn()
      .mockResolvedValue({ userId: 'usr_susp', accountStatus: 'suspended' });
    expect(
      await readAuthSession(
        { rawSessionToken: null, rawPendingCookie: pendingCookie, sessionSecret: SECRET },
        suspendedDeps,
      ),
    ).toEqual({ authenticated: false, user: null, pendingRegistration: null });
  });
});
