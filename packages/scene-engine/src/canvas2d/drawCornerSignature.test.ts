import { CORNER_SIGNATURE_MODE, ERROR_CODE } from '@vibestage/contracts';
import { describe, expect, it, vi } from 'vitest';
import type { Canvas2dContextLike } from '../types/sceneEngineTypes.js';
import {
  CornerSignatureValidationError,
  drawCornerSignature,
  MAX_CUSTOM_HANDLE_LENGTH,
  PLATFORM_SIGNATURE_LABEL,
  validateCustomSignatureHandle,
} from './drawCornerSignature.js';

interface RecordedDrawContext {
  readonly ctx: Canvas2dContextLike & {
    readonly getImageData: ReturnType<typeof vi.fn>;
    readonly putImageData: ReturnType<typeof vi.fn>;
  };
  readonly fillStyles: Array<string | CanvasGradient | CanvasPattern>;
  readonly strokeStyles: Array<string | CanvasGradient | CanvasPattern>;
  readonly drawnTexts: string[];
  readonly arcCalls: number;
}

function createRecordingContext(withCurves = true): RecordedDrawContext {
  const fillStyles: Array<string | CanvasGradient | CanvasPattern> = [];
  const strokeStyles: Array<string | CanvasGradient | CanvasPattern> = [];
  const drawnTexts: string[] = [];
  let arcCalls = 0;

  const ctx: Canvas2dContextLike & {
    readonly getImageData: ReturnType<typeof vi.fn>;
    readonly putImageData: ReturnType<typeof vi.fn>;
  } = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textBaseline: 'alphabetic',
    createLinearGradient: vi.fn(),
    createRadialGradient: vi.fn(),
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(() => {
      arcCalls += 1;
    }),
    stroke: vi.fn(() => strokeStyles.push(ctx.strokeStyle)),
    fill: vi.fn(() => fillStyles.push(ctx.fillStyle)),
    measureText: vi.fn((text: string) => ({ width: text.length * 9 })),
    fillText: vi.fn((text: string) => drawnTexts.push(text)),
    drawImage: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    closePath: vi.fn(),
    ...(withCurves ? { quadraticCurveTo: vi.fn() } : {}),
    getImageData: vi.fn(),
    putImageData: vi.fn(),
  };

  return {
    ctx,
    fillStyles,
    strokeStyles,
    drawnTexts,
    get arcCalls() {
      return arcCalls;
    },
  };
}

describe('drawCornerSignature (SPEC-005, BR-022..BR-024, BR-027)', () => {
  it('vẽ nhãn mặc định platform_badge có text Made with VibeStage, viền #27272A, chấm #FF5500 và không chạm pixel (BR-022, BR-024, TC-048)', () => {
    const rec = createRecordingContext(true);

    const result = drawCornerSignature(rec.ctx, 1080, 1350);

    expect(result.drawn).toBe(true);
    expect(result.mode).toBe(CORNER_SIGNATURE_MODE.PLATFORM_BADGE);
    expect(result.label).toBe(PLATFORM_SIGNATURE_LABEL);
    expect(result.bounds).not.toBeNull();
    expect(result.bounds!.x + result.bounds!.width).toBeLessThan(1080);
    expect(result.bounds!.y + result.bounds!.height).toBeLessThan(1350);
    expect(rec.drawnTexts).toEqual(['Made with VibeStage']);
    expect(rec.strokeStyles).toContain('#27272A');
    expect(rec.fillStyles).toContain('#FF5500');
    expect(rec.arcCalls).toBe(1);
    expect(rec.ctx.getImageData).not.toHaveBeenCalled();
    expect(rec.ctx.putImageData).not.toHaveBeenCalled();
  });

  it('chấp nhận custom_handle hợp lệ @minh.design và không vẽ chấm cam nền tảng (TC-016, BR-023)', () => {
    const rec = createRecordingContext(true);

    expect(validateCustomSignatureHandle('  @minh.design  ')).toEqual({ ok: true, handle: '@minh.design' });

    const result = drawCornerSignature(rec.ctx, 2160, 2700, {
      mode: CORNER_SIGNATURE_MODE.CUSTOM_HANDLE,
      customHandle: '@minh.design',
    });

    expect(result.drawn).toBe(true);
    expect(result.mode).toBe(CORNER_SIGNATURE_MODE.CUSTOM_HANDLE);
    expect(result.label).toBe('@minh.design');
    expect(rec.drawnTexts).toEqual(['@minh.design']);
    expect(rec.fillStyles).not.toContain('#FF5500');
    expect(rec.arcCalls).toBe(0);
  });

  it('từ chối custom_handle rỗng, > 32 ký tự, mạo danh, bypass Unicode/NFKD/homoglyph hoặc URL/domain cấm (TC-016, BR-023, BR-027)', () => {
    const invalidHandles = [
      '',
      '   ',
      'a'.repeat(MAX_CUSTOM_HANDLE_LENGTH + 1),
      'VibeStage Official',
      'Made with VibeStage',
      '@vibestage_team',
      'VïbeStage Official',
      'VibeStáge',
      'ＶｉｂｅＳｔａｇｅ',
      'VіbeStage',
      '\u200B',
      '\u202E',
      '\u2800',
      'https:\u200B//evil.com',
      'bit\u200B.ly/x',
      'https://evil.com',
      'ｈｔｔｐｓ://ｅｖｉｌ.ｃｏｍ',
      'ｂｉｔ.ｌｙ',
      'bit.ly/abc',
      'tinyurl.com/x',
      '//evil.io',
      '(www.evil.io)',
      '->phish.io/login',
    ];

    for (const badHandle of invalidHandles) {
      const checked = validateCustomSignatureHandle(badHandle);
      expect(checked.ok).toBe(false);
      if (!checked.ok) {
        expect(checked.errorCode).toBe(ERROR_CODE.ERR_INVALID_SIGNATURE_HANDLE);
      }

      const rec = createRecordingContext(true);
      try {
        drawCornerSignature(rec.ctx, 1080, 1080, {
          mode: CORNER_SIGNATURE_MODE.CUSTOM_HANDLE,
          customHandle: badHandle,
        });
        expect.unreachable(`Kỳ vọng ném lỗi cho handle không hợp lệ: ${badHandle}`);
      } catch (err) {
        expect(err).toBeInstanceOf(CornerSignatureValidationError);
        expect((err as CornerSignatureValidationError).code).toBe(ERROR_CODE.ERR_INVALID_SIGNATURE_HANDLE);
      }
      expect(rec.drawnTexts).toHaveLength(0);
    }

    const undefRec = createRecordingContext(true);
    expect(() =>
      drawCornerSignature(undefRec.ctx, 1080, 1080, {
        mode: CORNER_SIGNATURE_MODE.CUSTOM_HANDLE,
        customHandle: undefined,
      }),
    ).toThrow(CornerSignatureValidationError);
  });

  it('không gọi bất kỳ thao tác vẽ nào khi mode là none (BR-023)', () => {
    const rec = createRecordingContext(true);

    const result = drawCornerSignature(rec.ctx, 1080, 1350, { mode: CORNER_SIGNATURE_MODE.NONE });

    expect(result).toEqual({ drawn: false, mode: CORNER_SIGNATURE_MODE.NONE, label: null, bounds: null });
    expect(rec.ctx.beginPath).not.toHaveBeenCalled();
    expect(rec.ctx.fillText).not.toHaveBeenCalled();
    expect(rec.ctx.fill).not.toHaveBeenCalled();
    expect(rec.ctx.stroke).not.toHaveBeenCalled();
  });

  it('tính tỉ lệ đồng nhất theo cạnh ngắn Math.min(w, h) / 1080 trên 1:1, 4:5, 16:9, 2x và hỗ trợ fallback không có quadraticCurveTo', () => {
    const sq = drawCornerSignature(createRecordingContext(true).ctx, 1080, 1080);
    const portrait = drawCornerSignature(createRecordingContext(true).ctx, 1080, 1350);
    const landscape = drawCornerSignature(createRecordingContext(false).ctx, 1920, 1080);
    const twoX = drawCornerSignature(createRecordingContext(true).ctx, 2160, 2700);

    expect(sq.bounds!.height).toBe(40);
    expect(portrait.bounds!.height).toBe(40);
    expect(landscape.bounds!.height).toBe(40);
    expect(twoX.bounds!.height).toBe(80);
    expect(landscape.bounds!.x).toBeGreaterThan(portrait.bounds!.x);
  });

  it('ném RangeError khi kích thước canvas âm, bằng 0, không hữu hạn hoặc vượt 8192', () => {
    const rec = createRecordingContext(true);
    expect(() => drawCornerSignature(rec.ctx, 0, 1080)).toThrow(RangeError);
    expect(() => drawCornerSignature(rec.ctx, -100, 1080)).toThrow(RangeError);
    expect(() => drawCornerSignature(rec.ctx, 1080, Number.NaN)).toThrow(RangeError);
    expect(() => drawCornerSignature(rec.ctx, 8193, 1080)).toThrow(RangeError);
    expect(() => drawCornerSignature(rec.ctx, 1080, 9000)).toThrow(RangeError);
  });
});
