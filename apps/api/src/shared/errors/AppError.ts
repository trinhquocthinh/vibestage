import { ERROR_CODE, type ErrorCode } from '@vibestage/contracts';

// Tái xuất mã lỗi chuẩn cho tầng Domain dùng qua alias @api (tránh import package ngoài trong domain/).
export { ERROR_CODE };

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
