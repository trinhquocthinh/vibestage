import { ERROR_CODE } from '@vibestage/contracts';
import { AppError } from '../errors/AppError.js';

const MIN_QUOTA_SECRET_LENGTH = 16;
const LOCAL_DEV_QUOTA_SALT = 'vibestage-local-dev-quota-salt-do-not-use-in-prod-0001';

interface EnvWithOptionalQuotaSalt {
  readonly ENVIRONMENT: string;
  readonly SERVER_QUOTA_SALT?: unknown;
}

// Đọc khóa muối bí mật SERVER_QUOTA_SALT; chỉ cho phép fallback nội bộ ở môi trường local.
export function resolveQuotaSecret(env: EnvWithOptionalQuotaSalt): string {
  const raw = env.SERVER_QUOTA_SALT;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed.length >= MIN_QUOTA_SECRET_LENGTH) {
      return trimmed;
    }
  }

  if (env.ENVIRONMENT === 'local') {
    return LOCAL_DEV_QUOTA_SALT;
  }

  throw new AppError(ERROR_CODE.ERR_INTERNAL, 500, 'Quota signing secret is not configured.');
}
