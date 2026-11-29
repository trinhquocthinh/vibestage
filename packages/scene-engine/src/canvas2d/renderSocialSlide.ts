import {
  CORNER_SIGNATURE_MODE,
  ERROR_CODE,
  SOCIAL_ASPECT_RATIO,
  SOCIAL_EXPORT_SCALE,
  type SocialAspectRatio,
  type SocialExportScale,
} from '@vibestage/contracts';
import type {
  Canvas2dContextLike,
  CanvasSurfaceLike,
  HeroKeyframeRenderer,
  SceneParamUpdateResult,
} from '../types/sceneEngineTypes.js';
import {
  CornerSignatureValidationError,
  drawCornerSignature,
  validateCustomSignatureHandle,
  type CornerSignatureDrawResult,
  type CornerSignatureRenderConfig,
} from './drawCornerSignature.js';
import { MAX_EXPORT_DIMENSION } from './renderHeroPoster.js';

export const SOCIAL_SLIDE_BACKGROUND = '#09090B';
export const DEFAULT_SOCIAL_MIME_TYPE = 'image/png';
export const DEFAULT_SOCIAL_QUALITY = 0.92;

const BASE_RESOLUTIONS: Record<SocialAspectRatio, SocialSlideResolution> = {
  [SOCIAL_ASPECT_RATIO.SQUARE]: { width: 1080, height: 1080 },
  [SOCIAL_ASPECT_RATIO.PORTRAIT]: { width: 1080, height: 1350 },
  [SOCIAL_ASPECT_RATIO.LANDSCAPE]: { width: 1920, height: 1080 },
};

const SCALE_MULTIPLIERS: Record<SocialExportScale, number> = {
  [SOCIAL_EXPORT_SCALE.ONE_X]: 1,
  [SOCIAL_EXPORT_SCALE.TWO_X]: 2,
  [SOCIAL_EXPORT_SCALE.FOUR_X]: 4,
};

export interface SocialSlideResolution {
  readonly width: number;
  readonly height: number;
}

export interface SocialSlideOverrides {
  readonly headline?: string;
  readonly roleTag?: string;
  readonly body?: string;
}

export interface SocialSlideController<TParams = unknown> extends HeroKeyframeRenderer {
  getParams?(): TParams;
  updateParams?(patch: Partial<TParams> | Record<string, unknown>): SceneParamUpdateResult<TParams>;
}

export interface ComposeSocialSlideOptions<TParams = unknown> {
  readonly controller: SocialSlideController<TParams>;
  readonly aspectRatio: SocialAspectRatio;
  readonly scale?: SocialExportScale;
  readonly width?: number;
  readonly height?: number;
  readonly baseParameters?: Readonly<Record<string, unknown>>;
  readonly slideOverrides?: SocialSlideOverrides;
  readonly signature?: CornerSignatureRenderConfig;
  readonly createCanvas?: (width: number, height: number) => CanvasSurfaceLike;
}

export interface ComposeSocialSlideResult extends SocialSlideResolution {
  readonly canvas: CanvasSurfaceLike;
  readonly signature: CornerSignatureDrawResult;
}

export interface RenderSocialSlideOptions<TParams = unknown> extends ComposeSocialSlideOptions<TParams> {
  readonly mimeType?: 'image/png' | 'image/webp';
  readonly quality?: number;
}

export interface RenderSocialSlideResult extends SocialSlideResolution {
  readonly blob: Blob;
  readonly mimeType: 'image/png' | 'image/webp';
  readonly signature: CornerSignatureDrawResult;
}

function assertValidExportDimensions(width: number, height: number): void {
  const inRange = (n: number) => Number.isFinite(n) && n > 0 && n <= MAX_EXPORT_DIMENSION;
  if (!inRange(width) || !inRange(height)) {
    throw new RangeError(`Kích thước SocialSlide phải nằm trong khoảng (0, ${MAX_EXPORT_DIMENSION}].`);
  }
}

// Quy đổi tỷ lệ khung hình chuẩn và hệ số độ phân giải sang kích thước pixel thực (BR-020, BR-022, BR-023).
export function resolveSocialSlideResolution(
  aspectRatio: SocialAspectRatio,
  scale: SocialExportScale = SOCIAL_EXPORT_SCALE.ONE_X,
): SocialSlideResolution {
  if (!Object.hasOwn(BASE_RESOLUTIONS, aspectRatio) || !Object.hasOwn(SCALE_MULTIPLIERS, scale)) {
    throw new RangeError(`Tỷ lệ (${String(aspectRatio)}) hoặc hệ số (${String(scale)}) không hợp lệ.`);
  }
  const base = BASE_RESOLUTIONS[aspectRatio];
  const multiplier = SCALE_MULTIPLIERS[scale];
  const resolution = { width: base.width * multiplier, height: base.height * multiplier };
  assertValidExportDimensions(resolution.width, resolution.height);
  return resolution;
}

function defaultCreateCanvas(width: number, height: number): CanvasSurfaceLike {
  if (typeof document === 'undefined') {
    throw new Error('Môi trường hiện tại không có document để khởi tạo Canvas 2D.');
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function buildSlideParameterPatch(
  baseParameters?: Readonly<Record<string, unknown>>,
  slideOverrides?: SocialSlideOverrides,
): Record<string, unknown> | null {
  const patch: Record<string, unknown> = baseParameters ? { ...baseParameters } : {};
  if (slideOverrides?.headline !== undefined) patch.headline = slideOverrides.headline;
  if (slideOverrides?.roleTag !== undefined) patch.roleTag = slideOverrides.roleTag;
  return Object.keys(patch).length > 0 ? patch : null;
}

function drawCoverImage(
  ctx: Canvas2dContextLike,
  source: CanvasSurfaceLike,
  targetW: number,
  targetH: number,
): void {
  const srcRatio = Math.max(1, source.width) / Math.max(1, source.height);
  const dstRatio = targetW / targetH;
  const drawW = srcRatio > dstRatio ? targetH * srcRatio : targetW;
  const drawH = srcRatio > dstRatio ? targetH : targetW / srcRatio;
  ctx.drawImage(source, (targetW - drawW) / 2, (targetH - drawH) / 2, drawW, drawH);
}

function drawSlideBodyCaption(
  ctx: Canvas2dContextLike,
  body: string | undefined,
  width: number,
  height: number,
  signature: CornerSignatureDrawResult,
): void {
  const trimmed = body?.trim();
  if (!trimmed) return;
  const scale = Math.min(width, height) / 1080;
  const margin = Math.round(36 * scale);
  const fontSize = Math.max(12, Math.round(20 * scale));
  const maxWidth =
    signature.drawn && signature.bounds
      ? Math.max(120, signature.bounds.x - margin - 16)
      : width - margin * 2;
  ctx.save?.();
  ctx.font = `500 ${fontSize}px "Inter Variable", "Inter", system-ui, sans-serif`;
  ctx.fillStyle = '#E4E4E7';
  ctx.textBaseline = 'bottom';
  const lines: string[] = [];
  let current = '';
  for (const word of trimmed.split(/\s+/)) {
    const next = current ? `${current} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && current) {
      lines.push(current);
      current = word;
      if (lines.length === 2) break;
    } else current = next;
  }
  if (current && lines.length < 2) lines.push(current);
  const lineHeight = Math.round(fontSize * 1.35);
  lines.forEach((line, i) =>
    ctx.fillText(line, margin, height - margin - (lines.length - 1 - i) * lineHeight),
  );
  ctx.restore?.();
}

// Dựng khung hình Canvas 2D cho một trang SocialSlide tại HeroKeyframe kèm khôi phục tham số an toàn (BR-005, BR-021).
export function composeSocialSlideCanvas<TParams = unknown>(
  options: ComposeSocialSlideOptions<TParams>,
): ComposeSocialSlideResult {
  const { controller, aspectRatio, scale, baseParameters, slideOverrides, signature } = options;
  if (signature?.mode === CORNER_SIGNATURE_MODE.CUSTOM_HANDLE) {
    const checked = validateCustomSignatureHandle(signature.customHandle ?? '');
    if (!checked.ok) throw new CornerSignatureValidationError(checked.reason);
  }
  const resolved = resolveSocialSlideResolution(aspectRatio, scale);
  const width = options.width ?? resolved.width;
  const height = options.height ?? resolved.height;
  assertValidExportDimensions(width, height);

  const patch = buildSlideParameterPatch(baseParameters, slideOverrides);
  let previousParams: TParams | undefined;
  let shouldRestore = false;
  try {
    if (patch) {
      if (typeof controller.getParams !== 'function' || typeof controller.updateParams !== 'function') {
        throw new Error('Controller phải có đủ getParams() và updateParams() khi truyền tham số.');
      }
      previousParams = controller.getParams();
      shouldRestore = true;
      const updated = controller.updateParams(patch);
      if (!updated.ok) {
        throw new Error(
          `${updated.errorCode || ERROR_CODE.ERR_INVALID_SCENE_PARAMETER}: Tham số cảnh không hợp lệ.`,
        );
      }
    }
    const sourceCanvas = controller.renderAtHeroKeyframe(width, height);
    const output = Object.assign((options.createCanvas ?? defaultCreateCanvas)(width, height), {
      width,
      height,
    });
    const ctx = output.getContext('2d');
    if (!ctx) throw new Error('Không khởi tạo được ngữ cảnh Canvas 2D cho SocialSlide.');
    ctx.fillStyle = SOCIAL_SLIDE_BACKGROUND;
    ctx.fillRect(0, 0, width, height);
    drawCoverImage(ctx, sourceCanvas, width, height);
    const drawnSignature = drawCornerSignature(ctx, width, height, signature);
    drawSlideBodyCaption(ctx, slideOverrides?.body, width, height, drawnSignature);
    return { canvas: output, width, height, signature: drawnSignature };
  } finally {
    if (shouldRestore && previousParams !== undefined) controller.updateParams?.(previousParams);
  }
}

// Kết xuất một trang SocialSlide sang Blob PNG/WebP ở độ phân giải chuẩn kèm CornerSignature (SPEC-005).
export async function renderSocialSlide<TParams = unknown>(
  options: RenderSocialSlideOptions<TParams>,
): Promise<RenderSocialSlideResult> {
  const mimeType = options.mimeType ?? DEFAULT_SOCIAL_MIME_TYPE;
  const quality = options.quality ?? DEFAULT_SOCIAL_QUALITY;
  if (!Number.isFinite(quality) || quality <= 0 || quality > 1) {
    throw new RangeError('Chất lượng nén ảnh SocialSlide phải nằm trong khoảng (0, 1].');
  }
  const composed = composeSocialSlideCanvas(options);
  const { toBlob } = composed.canvas;
  if (typeof toBlob !== 'function') throw new Error('Canvas không hỗ trợ xuất Blob cho SocialSlide.');
  const blob = await new Promise<Blob>((resolve, reject) => {
    toBlob.call(
      composed.canvas,
      (res) =>
        res && res.size > 0 ? resolve(res) : reject(new Error('Không mã hóa được SocialSlide sang Blob.')),
      mimeType,
      quality,
    );
  });
  return { blob, width: composed.width, height: composed.height, mimeType, signature: composed.signature };
}
