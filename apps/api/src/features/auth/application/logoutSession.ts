import { ERROR_CODE } from '@vibestage/contracts';
import { hashSessionToken } from '@api/shared/auth/hashSessionToken.js';
import { AppError } from '@api/shared/errors/AppError.js';
import type { SessionRepositoryPort } from './ports/authPorts.js';

export interface LogoutSessionInput {
  readonly rawSessionToken: string | null;
}

export interface LogoutSessionDeps {
  readonly sessionRepository: SessionRepositoryPort;
  readonly now?: () => Date;
}

// Hủy phiên đăng nhập hiện tại trên D1 bằng bản băm SHA-256 của cookie vs_session (SPEC-003).
export async function logoutSession(
  input: LogoutSessionInput,
  deps: LogoutSessionDeps,
): Promise<{ readonly loggedOut: true }> {
  if (!input.rawSessionToken) {
    throw new AppError(
      ERROR_CODE.ERR_UNAUTHORIZED,
      401,
      'Authentication is required to perform this action.',
    );
  }

  const tokenHash = await hashSessionToken(input.rawSessionToken);
  const nowIso = (deps.now ? deps.now() : new Date()).toISOString();
  const deleted = await deps.sessionRepository.deleteActiveSessionByTokenHash(tokenHash, nowIso);
  if (!deleted) {
    throw new AppError(
      ERROR_CODE.ERR_UNAUTHORIZED,
      401,
      'Authentication is required to perform this action.',
    );
  }

  return { loggedOut: true };
}
