import type {
  PublicStageBlockDto,
  PublicStageViewDto,
  RemixPublicSceneResponse,
} from '@vibestage/contracts/public';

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

// Cổng giao tiếp tải hồ sơ công khai (credentials: 'omit') và nhân bản cảnh công khai (credentials: 'include').
export interface PublicStageApiPort {
  getPublicStage(normalizedHandle: string): Promise<PublicStageViewDto>;
  remixPublicScene(sceneId: string): Promise<RemixPublicSceneResponse>;
}

// Tay cầm điều khiển 1 ô WebGL đang hoạt động trong Single WebGL Pool của trang công khai (BR-030).
export interface PublicStageWebGLHandle {
  updatePointer(nx: number, ny: number): void;
  resize(width: number, height: number): void;
  release(): void;
}

export interface MountPublicStageTileInput {
  readonly block: PublicStageBlockDto;
  readonly container: HTMLElement;
  readonly onEvicted: () => void;
  readonly onContextLost: () => void;
  readonly isCancelled?: () => boolean;
}

// Cổng quản lý Lazy WebGL Pool dùng chung trên trang công khai S5 (<= 1 context đồng thời, TC-024/025).
export interface PublicStageWebGLPort {
  mountTile(input: MountPublicStageTileInput): Promise<PublicStageWebGLHandle | null>;
  disposeAll(): void;
  isUnavailable?(): boolean;
}
