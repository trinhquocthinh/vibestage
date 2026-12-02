import type {
  AuthSessionResponseDto,
  MyStageProfileResponse,
  StageProfileDto,
  UpsertStageProfileRequest,
} from '@vibestage/contracts';

// Lớp lỗi giao tiếp HTTP cho màn hình StageProfile Builder (/builder).
export class StageBuilderClientError extends Error {
  readonly code: string;
  readonly httpStatus: number;

  constructor(code: string, message: string, httpStatus: number) {
    super(message);
    this.name = 'StageBuilderClientError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

// Cổng giao tiếp API cho tính năng dựng hồ sơ Bento StageProfile (/builder).
export interface StageBuilderPort {
  getSession(): Promise<AuthSessionResponseDto>;
  getMyStageProfile(): Promise<MyStageProfileResponse>;
  upsertMyStageProfile(payload: UpsertStageProfileRequest): Promise<StageProfileDto>;
  logout(): Promise<void>;
}
