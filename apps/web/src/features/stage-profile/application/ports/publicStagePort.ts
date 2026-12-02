import type { PublicStageViewDto } from '@vibestage/contracts';

// Lỗi chuẩn hóa từ API đọc trang Hồ sơ Công khai GET /api/v1/stage-profiles/public/:handle.
export class PublicStageClientError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = 'PublicStageClientError';
    this.code = code;
    this.status = status;
  }
}

// Cổng giao tiếp tải dữ liệu hồ sơ công khai không gửi cookie phiên (BR-041).
export interface PublicStageApiPort {
  getPublicStage(normalizedHandle: string): Promise<PublicStageViewDto>;
}
