import { describe, expect, it, vi } from 'vitest';
import type { CanvasSurfaceLike } from '../types/sceneEngineTypes.js';
import {
  DEFAULT_POSTER_HEIGHT,
  DEFAULT_POSTER_QUALITY,
  DEFAULT_POSTER_WIDTH,
  renderHeroPoster,
} from './renderHeroPoster.js';

describe('renderHeroPoster', () => {
  it('chụp khung hình chuẩn HeroKeyframe kích thước mặc định 1080x1350 định dạng image/webp (BR-008)', async () => {
    const fakeBlob = new Blob(['webp-poster-bytes'], { type: 'image/webp' });
    const toBlob = vi.fn((cb: (blob: Blob | null) => void) => {
      cb(fakeBlob);
    });
    const fakeCanvas: CanvasSurfaceLike = {
      width: DEFAULT_POSTER_WIDTH,
      height: DEFAULT_POSTER_HEIGHT,
      getContext: () => null,
      toBlob,
    };
    const renderAtHeroKeyframe = vi.fn(() => fakeCanvas);

    const blob = await renderHeroPoster({ renderAtHeroKeyframe });

    expect(renderAtHeroKeyframe).toHaveBeenCalledWith(1080, 1350);
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/webp', DEFAULT_POSTER_QUALITY);
    expect(blob).toBe(fakeBlob);
    expect(blob.type).toBe('image/webp');
  });

  it('cho phép tùy chỉnh kích thước, chất lượng và định dạng ảnh xuất', async () => {
    const fakeBlob = new Blob(['png-bytes'], { type: 'image/png' });
    const toBlob = vi.fn((cb: (blob: Blob | null) => void) => {
      cb(fakeBlob);
    });
    const renderAtHeroKeyframe = vi.fn((width: number, height: number): CanvasSurfaceLike => ({
      width,
      height,
      getContext: () => null,
      toBlob,
    }));

    const blob = await renderHeroPoster(
      { renderAtHeroKeyframe },
      { width: 720, height: 900, quality: 0.85, mimeType: 'image/png' },
    );

    expect(renderAtHeroKeyframe).toHaveBeenCalledWith(720, 900);
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/png', 0.85);
    expect(blob).toBe(fakeBlob);
  });

  it('ném lỗi khi kích thước <= 0 hoặc không hữu hạn', async () => {
    const controller = {
      renderAtHeroKeyframe: vi.fn(),
    };

    await expect(renderHeroPoster(controller, { width: 0, height: 1350 })).rejects.toThrow();
    await expect(renderHeroPoster(controller, { width: 1080, height: -10 })).rejects.toThrow();
    await expect(renderHeroPoster(controller, { width: Number.NaN, height: 1350 })).rejects.toThrow();
    expect(controller.renderAtHeroKeyframe).not.toHaveBeenCalled();
  });

  it('ném lỗi khi canvas không hỗ trợ toBlob, trả về null hoặc Blob rỗng', async () => {
    await expect(
      renderHeroPoster({
        renderAtHeroKeyframe: () => ({ width: 1080, height: 1350, getContext: () => null }),
      }),
    ).rejects.toThrow();

    await expect(
      renderHeroPoster({
        renderAtHeroKeyframe: () => ({
          width: 1080,
          height: 1350,
          getContext: () => null,
          toBlob: (cb) => cb(null),
        }),
      }),
    ).rejects.toThrow();

    await expect(
      renderHeroPoster({
        renderAtHeroKeyframe: () => ({
          width: 1080,
          height: 1350,
          getContext: () => null,
          toBlob: (cb) => cb(new Blob([], { type: 'image/webp' })),
        }),
      }),
    ).rejects.toThrow();
  });
});
