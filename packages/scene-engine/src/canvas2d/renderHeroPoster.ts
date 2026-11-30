import type { HeroKeyframeRenderer } from '../types/sceneEngineTypes.js';

export const DEFAULT_POSTER_WIDTH = 1080;
export const DEFAULT_POSTER_HEIGHT = 1350;
export const DEFAULT_POSTER_QUALITY = 0.9;
export const MAX_EXPORT_DIMENSION = 8192;

export interface RenderHeroPosterOptions {
  readonly width?: number;
  readonly height?: number;
  readonly quality?: number;
  readonly mimeType?: 'image/webp' | 'image/png';
}

// Chụp khung hình tĩnh ScenePoster theo chuẩn HeroKeyframe ưu tiên định dạng WebP (BR-005, BR-008).
export async function renderHeroPoster(
  controller: HeroKeyframeRenderer,
  options?: RenderHeroPosterOptions,
): Promise<Blob> {
  const width = options?.width ?? DEFAULT_POSTER_WIDTH;
  const height = options?.height ?? DEFAULT_POSTER_HEIGHT;
  const quality = options?.quality ?? DEFAULT_POSTER_QUALITY;
  const mimeType = options?.mimeType ?? 'image/webp';

  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0 ||
    width > MAX_EXPORT_DIMENSION ||
    height > MAX_EXPORT_DIMENSION
  ) {
    throw new RangeError(
      `Kích thước ảnh bìa ScenePoster phải nằm trong khoảng (0, ${MAX_EXPORT_DIMENSION}].`,
    );
  }
  if (!Number.isFinite(quality) || quality <= 0 || quality > 1) {
    throw new RangeError('Chất lượng nén ảnh phải nằm trong khoảng (0, 1].');
  }

  const canvas = controller.renderAtHeroKeyframe(width, height);
  if (typeof canvas.toBlob !== 'function') {
    throw new Error('Canvas không hỗ trợ xuất Blob cho ScenePoster.');
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob!(
      (blob) => {
        if (!blob || blob.size === 0) {
          reject(new Error('Không thể mã hóa ScenePoster sang Blob hợp lệ.'));
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality,
    );
  });
}
