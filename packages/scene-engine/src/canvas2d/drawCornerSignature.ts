import {
  CORNER_SIGNATURE_MODE,
  ERROR_CODE,
  type CornerSignatureMode,
  type ErrorCode,
} from '@vibestage/contracts';
import type { Canvas2dContextLike } from '../types/sceneEngineTypes.js';
import { MAX_EXPORT_DIMENSION } from './renderHeroPoster.js';

export const PLATFORM_SIGNATURE_LABEL = 'Made with VibeStage';
export const MAX_CUSTOM_HANDLE_LENGTH = 32;

const SIGNATURE_BASE_SHORT_SIDE = 1080;
const FORBIDDEN_UNICODE_PATTERN = /[\p{Cc}\p{Cf}\p{Cs}]/u;
const FORBIDDEN_INVISIBLE_CODES = new Set([
  0x034f, 0x115f, 0x1160, 0x17b4, 0x17b5, 0x180e, 0x2800, 0x3164, 0xffa0,
]);
const PROTOCOL_PATTERN = /(?:[a-z][a-z0-9+.-]*:\/\/|\b(?:javascript|data):)/i;
const PROTOCOL_RELATIVE_PATTERN = /(?:^|[^a-z0-9:])\/\/[a-z0-9]/i;
const WWW_PREFIX_PATTERN = /(?:^|[^a-z0-9])www\./i;
const DOMAIN_WITH_PATH_PATTERN = /[a-z0-9-]+(?:\.[a-z0-9-]+)+\/\S*/i;
const PROHIBITED_DOMAINS =
  'bit.ly tinyurl.com t.co goo.gl ow.ly is.gd buff.ly cutt.ly rb.gy shorturl.at rebrand.ly tiny.cc evil.com phishing.com malware.com'.split(
    ' ',
  );
const CONFUSABLE_PAIRS = 'аaеeіiоoрpсcѕsуyхxνvαaεeοoρp。.｡.';
const CONFUSABLE_MAP = new Map<string, string>(
  Array.from({ length: CONFUSABLE_PAIRS.length / 2 }, (_, i) => [
    CONFUSABLE_PAIRS[i * 2]!,
    CONFUSABLE_PAIRS[i * 2 + 1]!,
  ]),
);

export interface CornerSignatureRenderConfig {
  readonly mode?: CornerSignatureMode | undefined;
  readonly customHandle?: string | undefined;
}

export type SignatureValidationResult =
  | { readonly ok: true; readonly handle: string }
  | { readonly ok: false; readonly errorCode: ErrorCode; readonly reason: string };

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

function normalizeForSecurityCheck(value: string): string {
  const folded = value
    .normalize('NFKD')
    .replace(/\p{Mn}/gu, '')
    .toLowerCase();
  let mapped = '';
  for (const ch of folded) {
    mapped += CONFUSABLE_MAP.get(ch) ?? ch;
  }
  return mapped;
}

function containsProhibitedDomain(normalized: string): boolean {
  if (
    PROTOCOL_PATTERN.test(normalized) ||
    PROTOCOL_RELATIVE_PATTERN.test(normalized) ||
    WWW_PREFIX_PATTERN.test(normalized) ||
    DOMAIN_WITH_PATH_PATTERN.test(normalized)
  ) {
    return true;
  }
  return PROHIBITED_DOMAINS.some((domain) => {
    const escaped = domain.replace(/\./g, '\\.');
    return new RegExp(`(?:^|[^a-z0-9-])${escaped}(?:$|[^a-z0-9-])`, 'i').test(normalized);
  });
}

function invalidHandle(reason: string): SignatureValidationResult {
  return { ok: false, errorCode: ERROR_CODE.ERR_INVALID_SIGNATURE_HANDLE, reason };
}

function hasForbiddenUnicode(value: string): boolean {
  if (FORBIDDEN_UNICODE_PATTERN.test(value)) return true;
  for (let i = 0; i < value.length; i += 1) {
    if (FORBIDDEN_INVISIBLE_CODES.has(value.charCodeAt(i))) return true;
  }
  return false;
}

// Kiểm tra chữ ký cá nhân custom_handle theo BR-023 & BR-027 (<= 32 ký tự, chống bypass Unicode/homoglyph/URL).
export function validateCustomSignatureHandle(rawHandle: string): SignatureValidationResult {
  if (hasForbiddenUnicode(rawHandle)) {
    return invalidHandle('Chữ ký cá nhân chứa ký tự ẩn hoặc điều khiển không hợp lệ.');
  }
  const trimmed = rawHandle.trim();
  if (trimmed.length === 0) {
    return invalidHandle('Chữ ký cá nhân không được để trống.');
  }
  if (trimmed.length > MAX_CUSTOM_HANDLE_LENGTH) {
    return invalidHandle(`Chữ ký cá nhân không được vượt quá ${MAX_CUSTOM_HANDLE_LENGTH} ký tự.`);
  }
  const normalized = normalizeForSecurityCheck(trimmed);
  const compact = normalized.replace(/[^a-z0-9]/g, '');
  if (compact.includes('vibestage')) {
    return invalidHandle('Chữ ký cá nhân không được mạo danh tên hoặc nhãn chính thức của VibeStage.');
  }
  if (containsProhibitedDomain(normalized)) {
    return invalidHandle('Chữ ký cá nhân không được chứa đường dẫn hoặc tên miền bị hạn chế.');
  }
  return { ok: true, handle: trimmed };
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
