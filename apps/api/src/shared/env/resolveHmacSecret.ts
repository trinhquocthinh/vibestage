import { ERROR_CODE } from '@vibestage/contracts';
import { AppError } from '../errors/AppError.js';

const MIN_SECRET_LENGTH = 32;

// Đọc khóa bí mật >= 32 ký tự cho từng môi trường; chỉ cho phép fallback nội bộ ở local ([INFO-E2-02]).
export function resolveHmacSecret(options: {
  readonly rawSecret: unknown;
  readonly environment: string;
  readonly localFallback: string;
  readonly missingErrorMessage: string;
}): string {
  const trimmed = typeof options.rawSecret === 'string' ? options.rawSecret.trim() : '';
  if (trimmed.length >= MIN_SECRET_LENGTH) {
    return trimmed;
  }

  if (options.environment === 'local') {
    return options.localFallback;
  }

  throw new AppError(ERROR_CODE.ERR_INTERNAL, 500, options.missingErrorMessage);
}
