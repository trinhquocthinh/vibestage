import type { ErrorCode } from '@vibestage/contracts';

// Lớp lỗi miền chuẩn hóa dùng chung cho tầng Domain & Application phía API.
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly httpStatus: number;

  constructor(code: ErrorCode, httpStatus: number, message: string) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}
