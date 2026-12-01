import { resolveHmacSecret } from './resolveHmacSecret.js';

const LOCAL_SESSION_FALLBACK = 'vibestage-local-dev-session-hmac-secret-do-not-use-0001';

// Đọc SESSION_HMAC_SECRET (>= 32 ký tự) để ký token trạng thái OAuth PKCE; chỉ dùng fallback nội bộ ở local.
export function resolveSessionSecret(env: {
  readonly ENVIRONMENT: string;
  readonly SESSION_HMAC_SECRET?: unknown;
}): string {
  return resolveHmacSecret({
    rawSecret: env.SESSION_HMAC_SECRET,
    environment: env.ENVIRONMENT,
    localFallback: LOCAL_SESSION_FALLBACK,
    missingErrorMessage: 'Session signing secret is not configured.',
  });
}
