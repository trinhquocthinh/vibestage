import { ERROR_CODE } from '@vibestage/contracts';
import { AppError } from '../errors/AppError.js';

const LOCAL_SESSION_FALLBACK = 'vibestage-local-dev-session-hmac-secret-do-not-use-0001';

// Đọc SESSION_HMAC_SECRET để ký token trạng thái OAuth PKCE; chỉ dùng fallback nội bộ ở môi trường local.
export function resolveSessionSecret(env: {
  readonly ENVIRONMENT: string;
  readonly SESSION_HMAC_SECRET?: unknown;
}): string {
  const secret = typeof env.SESSION_HMAC_SECRET === 'string' ? env.SESSION_HMAC_SECRET.trim() : '';
  if (secret.length >= 16) {
    return secret;
  }
  if (env.ENVIRONMENT === 'local') {
    return LOCAL_SESSION_FALLBACK;
  }
  throw new AppError(ERROR_CODE.ERR_INTERNAL, 500, 'Session signing secret is not configured.');
}
