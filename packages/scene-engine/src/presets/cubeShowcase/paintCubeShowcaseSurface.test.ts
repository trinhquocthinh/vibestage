import { describe, expect, it, vi } from 'vitest';
import type { Canvas2dContextLike, CanvasSurfaceLike } from '../../types/sceneEngineTypes.js';
import { DEFAULT_CUBE_SHOWCASE_PARAMS } from './cubeShowcasePreset.js';
import {
  paintCubeFrontFace,
  paintCubeRightFace,
  paintCubeStructuralFace,
  paintCubeTopFace,
} from './paintCubeShowcaseSurface.js';

function createSurfaceSpy(width: number, height: number) {
  const fillTextCalls: string[] = [];
  const grad = () => ({ addColorStop: vi.fn() });
  const ctx: Canvas2dContextLike = {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    font: '',
    textBaseline: 'alphabetic',
    createLinearGradient: vi.fn(grad),
    createRadialGradient: vi.fn(grad),
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    closePath: vi.fn(),
    measureText: vi.fn((t: string) => ({ width: t.length * 18 })),
    fillText: vi.fn((t: string) => void fillTextCalls.push(t)),
    drawImage: vi.fn(),
  };
  const canvas: CanvasSurfaceLike = { width, height, getContext: vi.fn(() => ctx) };
  return { canvas, ctx, fillTextCalls };
}

describe('paintCubeShowcaseSurface', () => {
  it('vẽ đầy đủ 4 mặt khối lập phương bằng Canvas2dContextLike và co gọn topBadge trong lề an toàn', () => {
    const front = createSurfaceSpy(768, 768);
    paintCubeFrontFace(front.canvas, DEFAULT_CUBE_SHOWCASE_PARAMS);
    expect(front.fillTextCalls.some((t) => t.includes('LAUNCH'))).toBe(true);

    const right = createSurfaceSpy(768, 768);
    paintCubeRightFace(right.canvas, DEFAULT_CUBE_SHOWCASE_PARAMS);
    expect(right.fillTextCalls.some((t) => t.includes('99.98%'))).toBe(true);
    expect(right.ctx.closePath).toHaveBeenCalledTimes(1);

    const top = createSurfaceSpy(768, 768);
    paintCubeTopFace(top.canvas, DEFAULT_CUBE_SHOWCASE_PARAMS);
    expect(top.ctx.arc).toHaveBeenCalledTimes(4);
    expect(top.fillTextCalls.some((t) => t.includes('BUILD 04'))).toBe(true);

    const narrowTop = createSurfaceSpy(320, 320);
    paintCubeTopFace(narrowTop.canvas, { ...DEFAULT_CUBE_SHOWCASE_PARAMS, topBadge: 'W'.repeat(28) });
    expect(narrowTop.fillTextCalls.at(-1)?.endsWith('…')).toBe(true);

    const structural = createSurfaceSpy(512, 512);
    paintCubeStructuralFace(structural.canvas, DEFAULT_CUBE_SHOWCASE_PARAMS.accentColor);
    expect(structural.ctx.stroke).toHaveBeenCalled();
  });

  it('giữ vòng tròn ngắm mặt trên phía trên topBadge và ngắt sạch từ đơn dài không khoảng trắng', () => {
    const top = createSurfaceSpy(768, 768);
    paintCubeTopFace(top.canvas, DEFAULT_CUBE_SHOWCASE_PARAMS);
    const arcCalls = vi.mocked(top.ctx.arc).mock.calls;
    const maxBottomY = Math.max(...arcCalls.map(([, cy, r]) => cy + r));
    expect(maxBottomY).toBeLessThan(768 - 160);

    const front = createSurfaceSpy(768, 768);
    paintCubeFrontFace(front.canvas, { ...DEFAULT_CUBE_SHOWCASE_PARAMS, primaryTitle: 'W'.repeat(40) });
    for (const line of front.fillTextCalls) {
      expect(front.ctx.measureText(line).width).toBeLessThanOrEqual(768 - 144);
    }

    const right = createSurfaceSpy(768, 768);
    paintCubeRightFace(right.canvas, { ...DEFAULT_CUBE_SHOWCASE_PARAMS, secondaryMetric: 'M'.repeat(32) });
    for (const line of right.fillTextCalls) {
      expect(right.ctx.measureText(line).width).toBeLessThanOrEqual(768 - 168);
    }
  });

  it('thoát an toàn không ném lỗi khi getContext(2d) trả về null', () => {
    const nullCanvas: CanvasSurfaceLike = { width: 768, height: 768, getContext: vi.fn(() => null) };
    expect(() => paintCubeFrontFace(nullCanvas, DEFAULT_CUBE_SHOWCASE_PARAMS)).not.toThrow();
    expect(() => paintCubeRightFace(nullCanvas, DEFAULT_CUBE_SHOWCASE_PARAMS)).not.toThrow();
    expect(() => paintCubeTopFace(nullCanvas, DEFAULT_CUBE_SHOWCASE_PARAMS)).not.toThrow();
    expect(() => paintCubeStructuralFace(nullCanvas, '#FF5500')).not.toThrow();
  });
});
