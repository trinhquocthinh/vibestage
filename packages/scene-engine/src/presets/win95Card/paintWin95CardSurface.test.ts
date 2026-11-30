import { describe, expect, it, vi } from 'vitest';
import type { Canvas2dContextLike, CanvasSurfaceLike } from '../../types/sceneEngineTypes.js';
import { paintWin95CardSurface } from './paintWin95CardSurface.js';
import { DEFAULT_WIN95_CARD_PARAMS } from './win95CardPreset.js';

function createSurfaceSpy(width = 960, height = 792) {
  const fillTextCalls: string[] = [];
  const fillStyles: Array<string | CanvasGradient | CanvasPattern> = [];
  const grad = () => ({ addColorStop: vi.fn() });
  const ctx: Canvas2dContextLike = {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    font: '',
    textBaseline: 'alphabetic',
    createLinearGradient: vi.fn(grad),
    createRadialGradient: vi.fn(grad),
    fillRect: vi.fn(() => void fillStyles.push(ctx.fillStyle)),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    closePath: vi.fn(),
    measureText: vi.fn((t: string) => ({ width: t.length * 16 })),
    fillText: vi.fn((t: string) => void fillTextCalls.push(t)),
    drawImage: vi.fn(),
  };
  const canvas: CanvasSurfaceLike = { width, height, getContext: vi.fn(() => ctx) };
  return { canvas, ctx, fillTextCalls, fillStyles };
}

describe('paintWin95CardSurface', () => {
  it('vẽ khung hộp thoại Win95 #C0C0C0, thanh tiêu đề, nút cửa sổ, thông điệp và nút CTA', () => {
    const spy = createSurfaceSpy(960, 792);
    paintWin95CardSurface(spy.canvas, DEFAULT_WIN95_CARD_PARAMS);

    expect(spy.fillStyles).toContain('#C0C0C0');
    expect(spy.fillStyles).toContain(DEFAULT_WIN95_CARD_PARAMS.titleBarColor);
    expect(spy.fillTextCalls.some((t) => t.includes('VIBESTAGE_95.EXE'))).toBe(true);
    expect(spy.fillTextCalls.some((t) => t.includes('System ready.'))).toBe(true);
    expect(spy.fillTextCalls.some((t) => t.includes('OK // LAUNCH'))).toBe(true);
    expect(spy.ctx.stroke).toHaveBeenCalled();
    expect(spy.ctx.arc).toHaveBeenCalled();
  });

  it('ngắt dòng an toàn chuỗi dialogMessage dài không có khoảng trắng và thu gọn title dài', () => {
    const spy = createSurfaceSpy(960, 792);
    paintWin95CardSurface(spy.canvas, {
      ...DEFAULT_WIN95_CARD_PARAMS,
      windowTitle: 'W'.repeat(32),
      dialogMessage: 'X'.repeat(64),
      ctaLabel: 'DEPLOY_BUILD_NOW!!',
    });

    for (const line of spy.fillTextCalls) {
      expect(spy.ctx.measureText(line).width).toBeLessThanOrEqual(720);
    }
    expect(spy.fillTextCalls.length).toBeGreaterThanOrEqual(4);
  });

  it('thoát an toàn không ném lỗi khi getContext(2d) trả về null', () => {
    const nullCanvas: CanvasSurfaceLike = { width: 960, height: 792, getContext: vi.fn(() => null) };
    expect(() => paintWin95CardSurface(nullCanvas, DEFAULT_WIN95_CARD_PARAMS)).not.toThrow();
  });
});
