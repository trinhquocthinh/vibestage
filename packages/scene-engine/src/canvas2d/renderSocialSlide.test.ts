import {
  CORNER_SIGNATURE_MODE,
  ERROR_CODE,
  SOCIAL_ASPECT_RATIO,
  SOCIAL_EXPORT_SCALE,
  type SocialAspectRatio,
  type SocialExportScale,
} from '@vibestage/contracts';
import { describe, expect, it, vi } from 'vitest';
import type { Canvas2dContextLike, CanvasSurfaceLike } from '../types/sceneEngineTypes.js';
import { CornerSignatureValidationError } from './drawCornerSignature.js';
import { MAX_EXPORT_DIMENSION, renderHeroPoster } from './renderHeroPoster.js';
import {
  renderSocialSlide,
  resolveSocialSlideResolution,
  SOCIAL_SLIDE_BACKGROUND,
  type SocialSlideController,
} from './renderSocialSlide.js';

interface HarnessOpts {
  readonly blobFactory?: () => Blob | null;
  readonly throwInToBlob?: Error;
  readonly noContext?: boolean;
  readonly noToBlob?: boolean;
}

const NOOP_KEYS =
  'createLinearGradient createRadialGradient beginPath moveTo lineTo arc stroke fill save restore closePath quadraticCurveTo'.split(
    ' ',
  );
const makeSurface = (width: number, height: number): CanvasSurfaceLike => ({
  width,
  height,
  getContext: () => null,
});

function createCanvasHarness(opts?: HarnessOpts) {
  const fillRects: Array<{ fillStyle: unknown; x: number; y: number; w: number; h: number }> = [];
  const drawnTexts: string[] = [];
  const drawImages: Array<{ dx: number; dy: number; dw: number; dh: number }> = [];
  const createCanvas = (width: number, height: number): CanvasSurfaceLike => {
    const noop = vi.fn();
    const ctx = {
      ...Object.fromEntries(NOOP_KEYS.map((key) => [key, noop])),
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      font: '',
      textBaseline: 'alphabetic' as CanvasTextBaseline,
      fillRect: (x: number, y: number, w: number, h: number) =>
        fillRects.push({ fillStyle: ctx.fillStyle, x, y, w, h }),
      measureText: (text: string) => ({ width: text.length * 14 }),
      fillText: (text: string) => drawnTexts.push(text),
      drawImage: (_i: unknown, dx: number, dy: number, dw: number, dh: number) =>
        drawImages.push({ dx, dy, dw, dh }),
    } as unknown as Canvas2dContextLike;
    const toBlob: CanvasSurfaceLike['toBlob'] = (cb, mimeType = 'image/png') => {
      if (opts?.throwInToBlob) throw opts.throwInToBlob;
      cb(opts?.blobFactory ? opts.blobFactory() : new Blob(['slide-bytes'], { type: mimeType }));
    };
    return {
      width,
      height,
      getContext: () => (opts?.noContext ? null : ctx),
      ...(opts?.noToBlob ? {} : { toBlob }),
    };
  };
  return { createCanvas, fillRects, drawnTexts, drawImages };
}

describe('resolveSocialSlideResolution (SPEC-005, BR-020, BR-022, BR-023)', () => {
  it('quy đổi chính xác 1:1, 4:5, 16:9 trên 1x, 2x, 4x (<= 8192) và chặn khóa sai/prototype', () => {
    const matrix: Array<[SocialAspectRatio, SocialExportScale | undefined, number, number]> = [
      [SOCIAL_ASPECT_RATIO.SQUARE, undefined, 1080, 1080],
      [SOCIAL_ASPECT_RATIO.PORTRAIT, undefined, 1080, 1350],
      [SOCIAL_ASPECT_RATIO.LANDSCAPE, undefined, 1920, 1080],
      ['1:1', SOCIAL_EXPORT_SCALE.TWO_X, 2160, 2160],
      ['4:5', SOCIAL_EXPORT_SCALE.TWO_X, 2160, 2700],
      ['16:9', SOCIAL_EXPORT_SCALE.TWO_X, 3840, 2160],
      ['1:1', SOCIAL_EXPORT_SCALE.FOUR_X, 4320, 4320],
      ['4:5', SOCIAL_EXPORT_SCALE.FOUR_X, 4320, 5400],
      ['16:9', SOCIAL_EXPORT_SCALE.FOUR_X, 7680, 4320],
    ];
    for (const [ratio, scale, width, height] of matrix) {
      const res = resolveSocialSlideResolution(ratio, scale);
      expect(res).toEqual({ width, height });
      expect(Math.max(res.width, res.height)).toBeLessThanOrEqual(MAX_EXPORT_DIMENSION);
    }
    expect(() => resolveSocialSlideResolution('9:16' as SocialAspectRatio)).toThrow(RangeError);
    expect(() => resolveSocialSlideResolution('toString' as SocialAspectRatio)).toThrow(RangeError);
    expect(() => resolveSocialSlideResolution('1:1', '8x' as SocialExportScale)).toThrow(RangeError);
  });
});

describe('renderSocialSlide (SPEC-005, TC-045, TC-048, BR-005, BR-021, BR-025)', () => {
  it('chụp tại HeroKeyframe trên 1:1, 4:5, 16:9 & 2x ra Blob khác rỗng, nền #09090B và có CornerSignature (TC-045, BR-005)', async () => {
    const cases = [
      [SOCIAL_ASPECT_RATIO.SQUARE, SOCIAL_EXPORT_SCALE.ONE_X, 1080, 1080],
      [SOCIAL_ASPECT_RATIO.PORTRAIT, SOCIAL_EXPORT_SCALE.ONE_X, 1080, 1350],
      [SOCIAL_ASPECT_RATIO.LANDSCAPE, SOCIAL_EXPORT_SCALE.ONE_X, 1920, 1080],
      [SOCIAL_ASPECT_RATIO.PORTRAIT, SOCIAL_EXPORT_SCALE.TWO_X, 2160, 2700],
    ] as const;
    for (const [aspectRatio, scale, w, h] of cases) {
      const harness = createCanvasHarness();
      const renderAtHeroKeyframe = vi.fn(makeSurface);
      const res = await renderSocialSlide({
        controller: { renderAtHeroKeyframe },
        aspectRatio,
        scale,
        createCanvas: harness.createCanvas,
      });
      expect(renderAtHeroKeyframe).toHaveBeenCalledWith(w, h);
      expect({ w: res.width, h: res.height, drawn: res.signature.drawn }).toEqual({ w, h, drawn: true });
      expect(res.blob.size).toBeGreaterThan(0);
      expect(harness.drawImages).toHaveLength(1);
      expect(harness.fillRects[0]).toEqual({ fillStyle: SOCIAL_SLIDE_BACKGROUND, x: 0, y: 0, w, h });
    }
  });

  it('áp baseParameters + slideOverrides (headline, roleTag, body không đè badge 32 ký tự), xử lý source.width = 0 và khôi phục previousParams (BR-021)', async () => {
    let current: Record<string, unknown> = { headline: 'Initial', roleTag: 'ORIG', accentColor: '#3B82F6' };
    const calls: Array<Record<string, unknown>> = [];
    const harness = createCanvasHarness();
    const controller: SocialSlideController<Record<string, unknown>> = {
      getParams: () => ({ ...current }),
      updateParams: (patch) => {
        calls.push({ ...(patch as Record<string, unknown>) });
        current = { ...current, ...(patch as Record<string, unknown>) };
        return { ok: true, params: { ...current } };
      },
      renderAtHeroKeyframe: (_w, height) => makeSurface(0, height),
    };
    const res = await renderSocialSlide({
      controller,
      aspectRatio: '4:5',
      baseParameters: { accentColor: '#FF5500' },
      slideOverrides: {
        headline: 'Slide 02',
        roleTag: 'CHAPTER 02',
        body: 'Chú thích giới thiệu chi tiết sản phẩm cho trang Carousel nhiều dòng',
      },
      signature: {
        mode: CORNER_SIGNATURE_MODE.CUSTOM_HANDLE,
        customHandle: '@minh.design.studio.creative.001',
      },
      createCanvas: harness.createCanvas,
    });
    expect(res.blob.size).toBeGreaterThan(0);
    expect(Number.isFinite(harness.drawImages[0]!.dh)).toBe(true);
    expect(calls[0]).toEqual({ accentColor: '#FF5500', headline: 'Slide 02', roleTag: 'CHAPTER 02' });
    expect(harness.drawnTexts.length).toBe(3);
    expect(current).toEqual({ headline: 'Initial', roleTag: 'ORIG', accentColor: '#3B82F6' });
  });

  it('khôi phục nguyên trạng previousParams khi toBlob/updateParams lỗi và báo lỗi khi thiếu getParams/updateParams (TC-048, BR-021, BR-025)', async () => {
    const initial = { headline: 'Origin', roleTag: 'TAG', accentColor: '#10B981' };
    let state = { ...initial };
    const ctrl: SocialSlideController<typeof initial> = {
      getParams: () => ({ ...state }),
      updateParams: (patch) => {
        state = { ...state, ...(patch as Partial<typeof initial>) };
        return { ok: true, params: { ...state } };
      },
      renderAtHeroKeyframe: makeSurface,
    };
    const crashCanvas = createCanvasHarness({ throwInToBlob: new Error('toBlob crashed') }).createCanvas;
    await expect(
      renderSocialSlide({
        controller: ctrl,
        aspectRatio: '1:1',
        baseParameters: { accentColor: '#FF5500' },
        slideOverrides: { headline: 'Temp' },
        createCanvas: crashCanvas,
      }),
    ).rejects.toThrow('toBlob crashed');
    expect(state).toEqual(initial);

    let restores = 0;
    const rejecting: SocialSlideController<typeof initial> = {
      getParams: () => ({ ...state }),
      updateParams: (p) =>
        (p as Record<string, unknown>).headline === 'Invalid'
          ? { ok: false, errorCode: ERROR_CODE.ERR_INVALID_SCENE_PARAMETER, fieldErrors: {}, params: state }
          : ((restores += 1), { ok: true, params: state }),
      renderAtHeroKeyframe: vi.fn(),
    };
    const okCanvas = createCanvasHarness().createCanvas;
    await expect(
      renderSocialSlide({
        controller: rejecting,
        aspectRatio: '1:1',
        slideOverrides: { headline: 'Invalid' },
        createCanvas: okCanvas,
      }),
    ).rejects.toThrow(ERROR_CODE.ERR_INVALID_SCENE_PARAMETER);
    expect(restores).toBe(1);
    expect(rejecting.renderAtHeroKeyframe).not.toHaveBeenCalled();

    const incomplete: SocialSlideController[] = [
      { renderAtHeroKeyframe: vi.fn(makeSurface) },
      {
        renderAtHeroKeyframe: vi.fn(makeSurface),
        updateParams: vi.fn(() => ({ ok: true as const, params: {} })),
      },
    ];
    for (const badCtrl of incomplete) {
      await expect(
        renderSocialSlide({
          controller: badCtrl,
          aspectRatio: '1:1',
          baseParameters: { accentColor: '#FF5500' },
          createCanvas: okCanvas,
        }),
      ).rejects.toThrow(/getParams\(\) và updateParams\(\)/);
      expect(badCtrl.renderAtHeroKeyframe).not.toHaveBeenCalled();
    }
  });

  it('từ chối custom_handle sai, quality/canvas lỗi và kích thước vượt MAX_EXPORT_DIMENSION 8192 ([INFO-04])', async () => {
    const renderAtHeroKeyframe = vi.fn(makeSurface);
    const controller = { renderAtHeroKeyframe };
    const createCanvas = createCanvasHarness().createCanvas;
    const badSig = { mode: CORNER_SIGNATURE_MODE.CUSTOM_HANDLE, customHandle: 'VibeStage Official' };
    const tooWide = MAX_EXPORT_DIMENSION + 1;
    await expect(
      renderSocialSlide({ controller, aspectRatio: '4:5', signature: badSig, createCanvas }),
    ).rejects.toThrow(CornerSignatureValidationError);
    await expect(renderHeroPoster(controller, { width: tooWide, height: 1080 })).rejects.toThrow(RangeError);
    await expect(
      renderSocialSlide({ controller, aspectRatio: '16:9', width: tooWide, height: 1080, createCanvas }),
    ).rejects.toThrow(RangeError);
    expect(renderAtHeroKeyframe).not.toHaveBeenCalled();

    const extras = [
      { quality: 0 },
      { createCanvas: createCanvasHarness({ noContext: true }).createCanvas },
      { createCanvas: createCanvasHarness({ noToBlob: true }).createCanvas },
      { createCanvas: createCanvasHarness({ blobFactory: () => null }).createCanvas },
    ];
    for (const extra of extras) {
      await expect(renderSocialSlide({ controller, aspectRatio: '1:1', ...extra })).rejects.toThrow();
    }
  });
});
