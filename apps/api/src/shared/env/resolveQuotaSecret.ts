import { resolveHmacSecret } from './resolveHmacSecret.js';

const LOCAL_DEV_QUOTA_SALT = 'vibestage-local-dev-quota-salt-do-not-use-in-prod-0001';

interface EnvWithOptionalQuotaSalt {
  readonly ENVIRONMENT: string;
  readonly SERVER_QUOTA_SALT?: unknown;
}

// Đọc khóa muối bí mật SERVER_QUOTA_SALT (>= 32 ký tự); chỉ cho phép fallback nội bộ ở môi trường local.
export function resolveQuotaSecret(env: EnvWithOptionalQuotaSalt): string {
  return resolveHmacSecret({
    rawSecret: env.SERVER_QUOTA_SALT,
    environment: env.ENVIRONMENT,
    localFallback: LOCAL_DEV_QUOTA_SALT,
    missingErrorMessage: 'Quota signing secret is not configured.',
  });
}
