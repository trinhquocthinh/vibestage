import type { AuthSessionResponseDto } from '@vibestage/contracts';
import { hashSessionToken } from '@api/shared/auth/hashSessionToken.js';
import { sha256Hex } from '@api/shared/utils/crypto/hmacSign.js';
import type { RegistrationRepositoryPort, SessionRepositoryPort } from './ports/authPorts.js';
import { verifyPendingOAuthCookie } from './verifyPendingOAuthCookie.js';

interface ReadAuthSessionInput {
  readonly rawSessionToken: string | null;
  readonly rawPendingCookie: string | null;
  readonly sessionSecret: string;
}

interface ReadAuthSessionDeps {
  readonly sessionRepository: SessionRepositoryPort;
  readonly registrationRepository: RegistrationRepositoryPort;
  readonly now?: () => number;
}

// Đọc trạng thái phiên đăng nhập hiện tại hoặc ngữ cảnh pending-onboarding (E3-S1-T2a).
export async function readAuthSession(
  input: ReadAuthSessionInput,
  deps: ReadAuthSessionDeps,
): Promise<AuthSessionResponseDto> {
  const nowMs = deps.now ? deps.now() : Date.now();
  if (input.rawSessionToken) {
    const tokenHash = await hashSessionToken(input.rawSessionToken);
    const user = await deps.registrationRepository.findSessionUserProfile(tokenHash, new Date(nowMs));
    if (user) {
      const proIntentRecorded = deps.registrationRepository.hasProIntentClick
        ? await deps.registrationRepository.hasProIntentClick(user.id)
        : false;
      return {
        authenticated: true,
        user,
        pendingRegistration: null,
        ...(proIntentRecorded ? { proIntentRecorded: true } : {}),
      };
    }
  }

  const pending = await verifyPendingOAuthCookie(input.rawPendingCookie, input.sessionSecret, nowMs);
  if (pending) {
    const subjectHash = await sha256Hex(pending.providerSubject.trim());
    const blocked = await deps.sessionRepository.isIdentityBlocked(pending.provider, subjectHash);
    const existing = blocked
      ? null
      : ((await deps.sessionRepository.findIdentityAccount(pending.provider, pending.providerSubject)) ??
        (await deps.sessionRepository.findUserByVerifiedEmail(pending.email)));
    if (!blocked && existing?.accountStatus !== 'suspended') {
      return {
        authenticated: false,
        user: null,
        pendingRegistration: {
          provider: pending.provider,
          email: pending.email,
          displayName: pending.displayName,
          avatarUrl: pending.avatarUrl,
          redirectAfterLogin: pending.redirectAfterLogin,
        },
      };
    }
  }

  return { authenticated: false, user: null, pendingRegistration: null };
}
