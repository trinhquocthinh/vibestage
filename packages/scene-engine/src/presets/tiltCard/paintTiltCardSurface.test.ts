import { describe, expect, it, vi } from 'vitest';
import type { Canvas2dContextLike, CanvasSurfaceLike } from '../../types/sceneEngineTypes.js';
import { DEFAULT_TILT_CARD_PARAMS } from './tiltCardPreset.js';
import { paintTiltCardSurface } from './paintTiltCardSurface.js';

function createFake2dContext(): {
  ctx: Canvas2dContextLike;
  fillTextCalls: Array<{ text: string; x: number; y: number; fillStyle: unknown }>;
  fillCalls: Array<{ fillStyle: unknown }>;
  arcCalls: Array<[number, number, number, number, number]>;
} {
  const fillTextCalls: Array<{ text: string; x: number; y: number; fillStyle: unknown }> = [];
  const fillCalls: Array<{ fillStyle: unknown }> = [];
  const arcCalls: Array<[number, number, number, number, number]> = [];

  const ctx: Canvas2dContextLike = {
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    font: '',
    textBaseline: 'alphabetic',
    createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn((x: number, y: number, r: number, s: number, e: number) => {
      arcCalls.push([x, y, r, s, e]);
    }),
    stroke: vi.fn(),
    fill: vi.fn(() => {
      fillCalls.push({ fillStyle: ctx.fillStyle });
    }),
    measureText: vi.fn((text: string) => ({ width: text.length * 40 })),
    fillText: vi.fn((text: string, x: number, y: number) => {
      fillTextCalls.push({ text, x, y, fillStyle: ctx.fillStyle });
    }),
    drawImage: vi.fn(),
  };

  return { ctx, fillTextCalls, fillCalls, arcCalls };
}

describe('paintTiltCardSurface', () => {
  it('vẽ nền gradient, chấm accent, roleTag viết hoa, tiêu đề ngắt tối đa 4 dòng và nhãn LUX', () => {
    const { ctx, fillTextCalls, fillCalls, arcCalls } = createFake2dContext();
    const canvas: CanvasSurfaceLike = {
      width: 960,
      height: 1200,
      getContext: vi.fn(() => ctx),
    };

    paintTiltCardSurface(canvas, {
      ...DEFAULT_TILT_CARD_PARAMS,
      headline: 'Alpha Beta Gamma Delta Epsilon Zeta Eta Theta Iota Kappa Lambda Mu',
      roleTag: 'available now',
      accentColor: '#22D3EE',
      lightIntensity: 1.15,
    });

    expect(ctx.createLinearGradient).toHaveBeenCalledWith(0, 0, 960, 1200);
    expect(ctx.createRadialGradient).toHaveBeenCalled();
    expect(ctx.fillRect).toHaveBeenCalledWith(0, 0, 960, 1200);

    expect(arcCalls).toEqual([[82, 98, 7, 0, Math.PI * 2]]);
    expect(fillCalls).toContainEqual({ fillStyle: '#22D3EE' });

    const texts = fillTextCalls.map((entry) => entry.text);
    expect(texts).toContain('AVAILABLE NOW');
    expect(texts).toContain('SCENE // 3D GLASS TILT');
    expect(texts).toContain('LUX 1.15');

    const headlineLines = fillTextCalls.filter((entry) => entry.x === 72 && entry.y >= 220 && entry.y < 600);
    expect(headlineLines.length).toBeGreaterThan(1);
    expect(headlineLines.length).toBeLessThanOrEqual(4);
  });

  it('thoát an toàn không ném lỗi khi canvas không trả về ngữ cảnh 2D', () => {
    const canvas: CanvasSurfaceLike = {
      width: 960,
      height: 1200,
      getContext: vi.fn(() => null),
    };

    expect(() => paintTiltCardSurface(canvas, DEFAULT_TILT_CARD_PARAMS)).not.toThrow();
  });
});
