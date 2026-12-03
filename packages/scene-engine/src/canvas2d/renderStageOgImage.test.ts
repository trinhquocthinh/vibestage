import { describe, expect, it, vi } from 'vitest';
import {
  composeStageOgCanvas,
  MAX_STAGE_OG_BYTES,
  renderStageOgImage,
  STAGE_OG_HEIGHT,
  STAGE_OG_WIDTH,
  type OgCanvas2dContextLike,
  type OgCanvasLike,
} from './renderStageOgImage.js';

interface RecordedCanvas {
  width: number;
  height: number;
  fillRects: Array<{ fillStyle: string; x: number; y: number; w: number; h: number }>;
  drawImages: Array<readonly unknown[]>;
  texts: Array<{ text: string; x: number; y: number; font: string; fillStyle: string }>;
  toBlobCalls: Array<{ mime: string | undefined; quality: number | undefined }>;
  ctx: OgCanvas2dContextLike;
  canvas: OgCanvasLike;
}

function createFakeCtx(
  rec: Pick<RecordedCanvas, 'fillRects' | 'drawImages' | 'texts'>,
): OgCanvas2dContextLike {
  let fillStyle: string | CanvasGradient | CanvasPattern = '#000000';
  let strokeStyle: string | CanvasGradient | CanvasPattern = '#000000';
  let font = '700 56px sans-serif';
  return {
    get fillStyle() {
      return fillStyle;
    },
    set fillStyle(v: string | CanvasGradient | CanvasPattern) {
      fillStyle = v;
    },
    get strokeStyle() {
      return strokeStyle;
    },
    set strokeStyle(v: string | CanvasGradient | CanvasPattern) {
      strokeStyle = v;
    },
    get font() {
      return font;
    },
    set font(v: string) {
      font = v;
    },
    lineWidth: 1,
    textBaseline: 'alphabetic' as CanvasTextBaseline,
    textAlign: 'left' as CanvasTextAlign,
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    strokeRect: vi.fn(),
    fillRect(x: number, y: number, w: number, h: number) {
      rec.fillRects.push({ fillStyle: String(fillStyle), x, y, w, h });
    },
    drawImage(...args: unknown[]) {
      rec.drawImages.push(args);
    },
    measureText(text: string) {
      const px = Number(/(\d+)px/.exec(font)?.[1] ?? '24');
      const factor = font.includes('Mono') ? 0.62 : 0.56;
      return { width: Array.from(text).length * px * factor };
    },
    fillText(text: string, x: number, y: number) {
      rec.texts.push({ text, x, y, font, fillStyle: String(fillStyle) });
    },
  };
}

function createMockCanvas(
  blobFactory: (mime: string | undefined, quality: number | undefined) => Blob | null = (mime) =>
    new Blob([new Uint8Array(12_000)], { type: mime ?? 'image/webp' }),
): RecordedCanvas {
  const rec: RecordedCanvas = {
    width: 0,
    height: 0,
    fillRects: [],
    drawImages: [],
    texts: [],
    toBlobCalls: [],
    ctx: null as unknown as ReturnType<typeof createFakeCtx>,
    canvas: null as unknown as RecordedCanvas['canvas'],
  };
  rec.ctx = createFakeCtx(rec);
  rec.canvas = {
    get width() {
      return rec.width;
    },
    set width(v: number) {
      rec.width = v;
    },
    get height() {
      return rec.height;
    },
    set height(v: number) {
      rec.height = v;
    },
    getContext: (kind: string) => (kind === '2d' ? rec.ctx : null),
    toBlob: (cb, mime, quality) => {
      rec.toBlobCalls.push({ mime, quality });
      cb(blobFactory(mime, quality));
    },
  };
  return rec;
}

describe('renderStageOgImage (SPEC-007, SPEC-008, DC §8.1)', () => {
  it('vẽ khung 1200x630 nền #09090B, cắt cover nửa trái, chữ trong vùng an toàn 1080x560 và tôn trọng showFooterBadge', () => {
    const withBadge = createMockCanvas();
    const fakeImg = {} as CanvasImageSource;
    composeStageOgCanvas(withBadge.canvas, withBadge.ctx, {
      displayName: 'Minh Nguyen Creative Studio',
      handle: 'minh-design',
      showFooterBadge: true,
      heroPosterImage: fakeImg,
      heroPosterWidth: 1080,
      heroPosterHeight: 1350,
    });

    expect(withBadge.width).toBe(STAGE_OG_WIDTH);
    expect(withBadge.height).toBe(STAGE_OG_HEIGHT);
    expect(withBadge.fillRects[0]).toEqual({
      fillStyle: '#09090B',
      x: 0,
      y: 0,
      w: 1200,
      h: 630,
    });
    expect(withBadge.drawImages).toHaveLength(1);
    expect(withBadge.drawImages[0]!.slice(5)).toEqual([0, 0, 600, 630]);

    for (const t of withBadge.texts) {
      expect(t.x).toBeGreaterThanOrEqual(640);
      expect(t.x).toBeLessThanOrEqual(1120);
      expect(t.y).toBeGreaterThanOrEqual(56);
      expect(t.y).toBeLessThanOrEqual(574);
    }
    expect(withBadge.texts.some((t) => t.text === '@minh-design')).toBe(true);
    expect(withBadge.texts.some((t) => t.text === 'Made with VibeStage')).toBe(true);

    // Tài khoản Pro ẩn nhãn, @handle 30 ký tự co chữ nằm gọn vùng an toàn 1080x560 (biên phải <= 1140) và không cắt đôi surrogate emoji.
    const noBadge = createMockCanvas();
    composeStageOgCanvas(noBadge.canvas, noBadge.ctx, {
      displayName: 'Pro Studio 🚀🚀🚀🚀🚀🚀🚀🚀🚀🚀🚀🚀🚀🚀🚀🚀🚀🚀🚀🚀',
      handle: `@${'a'.repeat(30)}`,
      showFooterBadge: false,
      heroPosterImage: null,
    });
    expect(noBadge.drawImages).toHaveLength(0);
    expect(noBadge.fillRects.some((r) => r.fillStyle === '#18181B')).toBe(true);
    expect(noBadge.texts.some((t) => t.text === 'Made with VibeStage')).toBe(false);
    for (const t of noBadge.texts) {
      noBadge.ctx.font = t.font;
      expect(t.x + noBadge.ctx.measureText(t.text).width).toBeLessThanOrEqual(1140);
      expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(t.text)).toBe(
        false,
      );
    }
  });

  it('hạ dần chất lượng WebP khi vượt 300KB, nhận diện silent PNG fallback WebKit sau 1 lần toBlob và fallback PNG khi null', async () => {
    const stepDown = createMockCanvas((mime, quality) => {
      const size = (quality ?? 1) > 0.75 ? MAX_STAGE_OG_BYTES + 20_000 : 120_000;
      return new Blob([new Uint8Array(size)], { type: mime ?? 'image/webp' });
    });
    const webpRes = await renderStageOgImage({
      displayName: 'Minh Design',
      handle: 'minh-design',
      showFooterBadge: true,
      createCanvas: () => stepDown.canvas,
    });
    expect(webpRes.mimeType).toBe('image/webp');
    expect(webpRes.width).toBe(1200);
    expect(webpRes.height).toBe(630);
    expect(webpRes.blob.size).toBeLessThanOrEqual(MAX_STAGE_OG_BYTES);
    expect(stepDown.toBlobCalls.map((c) => c.quality)).toEqual([0.9, 0.8, 0.7]);

    // WebKit silent PNG fallback: toBlob('image/webp') trả Blob type='image/png' -> dừng ngay sau 1 lần gọi, trả mimeType='image/png'.
    const silentPng = createMockCanvas(() => new Blob([new Uint8Array(40_000)], { type: 'image/png' }));
    const silentRes = await renderStageOgImage({
      displayName: 'Minh Design',
      handle: 'minh-design',
      showFooterBadge: true,
      createCanvas: () => silentPng.canvas,
    });
    expect(silentRes.mimeType).toBe('image/png');
    expect(silentPng.toBlobCalls).toHaveLength(1);

    const pngFallback = createMockCanvas((mime) =>
      mime === 'image/webp' ? null : new Blob([new Uint8Array(40_000)], { type: 'image/png' }),
    );
    const pngRes = await renderStageOgImage({
      displayName: 'Minh Design',
      handle: 'minh-design',
      showFooterBadge: false,
      createCanvas: () => pngFallback.canvas,
    });
    expect(pngRes.mimeType).toBe('image/png');
    expect(pngRes.blob.size).toBe(40_000);
  });
});
