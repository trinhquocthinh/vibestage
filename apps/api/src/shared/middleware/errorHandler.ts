import { ERROR_CODE } from '@vibestage/contracts';
import type { ErrorHandler } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { AppError } from '../errors/AppError.js';

// Bộ xử lý lỗi tập trung: chuẩn hóa cấu trúc { error: { code, message } } và ẩn stack trace (04-sdd §4.3).
export const apiErrorHandler: ErrorHandler = (err, c) => {
  if (err instanceof AppError) {
    return c.json(
      { error: { code: err.code, message: err.message } },
      err.httpStatus as ContentfulStatusCode,
    );
  }

  return c.json(
    {
      error: {
        code: ERROR_CODE.ERR_INTERNAL,
        message: 'An unexpected error occurred. Please try again later.',
      },
    },
    500,
  );
};
