import {
  CORNER_SIGNATURE_MODE,
  ERROR_CODE,
  MAX_CUSTOM_HANDLE_LENGTH,
  validateCustomSignatureHandle,
  type CornerSignatureMode,
  type ErrorCode,
  type SignatureValidationResult,
} from '@vibestage/contracts';
import type { Canvas2dContextLike } from '../types/sceneEngineTypes.js';
import { MAX_EXPORT_DIMENSION } from './renderHeroPoster.js';

export { MAX_CUSTOM_HANDLE_LENGTH, validateCustomSignatureHandle, type SignatureValidationResult };

export const PLATFORM_SIGNATURE_LABEL = 'Made with VibeStage';

const SIGNATURE_BASE_SHORT_SIDE = 1080;

export interface CornerSignatureRenderConfig {
  readonly mode?: CornerSignatureMode | undefined;
  readonly customHandle?: string | undefined;
}

export interface CornerSignatureBounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface CornerSignatureDrawResult {
  readonly drawn: boolean;
  readonly mode: CornerSignatureMode;
  readonly label: string | null;
  readonly bounds: CornerSignatureBounds | null;
}

// Lỗi xác thực chữ ký cá nhân custom_handle gắn mã chuẩn ERR_INVALID_SIGNATURE_HANDLE (BR-023, BR-027).
export class CornerSignatureValidationError extends Error {
  readonly code: ErrorCode = ERROR_CODE.ERR_INVALID_SIGNATURE_HANDLE;

  constructor(message: string) {
    super(message);
    this.name = 'CornerSignatureValidationError';
  }
}

function drawRoundedPill(
  ctx: Canvas2dContextLike,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  if (typeof ctx.quadraticCurveTo === 'function') {
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + width - r, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + r);
    ctx.lineTo(x + width, y + height - r);
    ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    ctx.lineTo(x + r, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
  } else {
    ctx.moveTo(x, y);
    ctx.lineTo(x + width, y);
    ctx.lineTo(x + width, y + height);
    ctx.lineTo(x, y + height);
    ctx.lineTo(x, y);
  }
  ctx.closePath?.();
}

function resolveSignatureLabel(config?: CornerSignatureRenderConfig): {
  readonly mode: CornerSignatureMode;
  readonly label: string | null;
  readonly showPlatformDot: boolean;
} {
  const mode = config?.mode ?? CORNER_SIGNATURE_MODE.PLATFORM_BADGE;
  if (mode === CORNER_SIGNATURE_MODE.NONE) {
    return { mode, label: null, showPlatformDot: false };
  }
  if (mode === CORNER_SIGNATURE_MODE.CUSTOM_HANDLE) {
    const checked = validateCustomSignatureHandle(config?.customHandle ?? '');
    if (!checked.ok) {
      throw new CornerSignatureValidationError(checked.reason);
    }
    return { mode, label: checked.handle, showPlatformDot: false };
  }
  return { mode, label: PLATFORM_SIGNATURE_LABEL, showPlatformDot: true };
}

// Vẽ nhãn nhận diện góc CornerSignature trên Canvas 2D, tuyệt đối không nhúng mã ẩn mức pixel (BR-022..BR-024).
export function drawCornerSignature(
  ctx: Canvas2dContextLike,
  canvasWidth: number,
  canvasHeight: number,
  config?: CornerSignatureRenderConfig,
): CornerSignatureDrawResult {
  const validDims =
    Number.isFinite(canvasWidth) &&
    Number.isFinite(canvasHeight) &&
    canvasWidth > 0 &&
    canvasHeight > 0 &&
    canvasWidth <= MAX_EXPORT_DIMENSION &&
    canvasHeight <= MAX_EXPORT_DIMENSION;
  if (!validDims) {
    throw new RangeError(`Kích thước canvas vẽ CornerSignature phải trong (0, ${MAX_EXPORT_DIMENSION}].`);
  }

  const resolved = resolveSignatureLabel(config);
  if (!resolved.label) {
    return { drawn: false, mode: resolved.mode, label: null, bounds: null };
  }

  const scale = Math.min(canvasWidth, canvasHeight) / SIGNATURE_BASE_SHORT_SIDE;
  const padX = Math.round(18 * scale);
  const badgeH = Math.round(40 * scale);
  const margin = Math.round(36 * scale);
  const dotRadius = Math.round(4.5 * scale);
  const dotGap = Math.round(10 * scale);
  const fontSize = Math.max(10, Math.round(16 * scale));

  ctx.save?.();
  ctx.font = `600 ${fontSize}px "Inter Variable", "Inter", system-ui, sans-serif`;
  const textWidth = ctx.measureText(resolved.label).width;
  const dotSectionWidth = resolved.showPlatformDot ? dotRadius * 2 + dotGap : 0;
  const badgeW = Math.round(padX * 2 + dotSectionWidth + textWidth);
  const x = Math.round(canvasWidth - margin - badgeW);
  const y = Math.round(canvasHeight - margin - badgeH);

  drawRoundedPill(ctx, x, y, badgeW, badgeH, badgeH / 2);
  ctx.fillStyle = 'rgba(17, 17, 20, 0.88)';
  ctx.fill();
  ctx.lineWidth = Math.max(1, 1.5 * scale);
  ctx.strokeStyle = '#27272A';
  ctx.stroke();

  if (resolved.showPlatformDot) {
    ctx.beginPath();
    ctx.arc(x + padX + dotRadius, y + badgeH / 2, dotRadius, 0, Math.PI * 2);
    ctx.fillStyle = '#FF5500';
    ctx.fill();
  }

  ctx.fillStyle = '#FAFAFA';
  ctx.textBaseline = 'middle';
  ctx.fillText(resolved.label, x + padX + dotSectionWidth, y + badgeH / 2 + scale * 0.5);
  ctx.restore?.();

  return {
    drawn: true,
    mode: resolved.mode,
    label: resolved.label,
    bounds: { x, y, width: badgeW, height: badgeH },
  };
}
