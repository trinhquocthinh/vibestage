export const STAGE_OG_WIDTH = 1200;
export const STAGE_OG_HEIGHT = 630;
export const MAX_STAGE_OG_BYTES = 307_200;

const OG_BG = '#09090B';
const OG_PANEL_BG = '#18181B';
const OG_BORDER = '#27272A';
const OG_TEXT_PRIMARY = '#FAFAFA';
const OG_TEXT_SECONDARY = '#A1A1AA';
const OG_ACCENT = '#FF5500';
const SPLIT_X = 600;
const SAFE_LEFT = 640;
const SAFE_WIDTH = 480;
const HANDLE_FONT_SIZES = [28, 24, 21, 18] as const;
const WEBP_QUALITY_STEPS = [0.9, 0.8, 0.7, 0.58, 0.42, 0.3] as const;

export interface OgCanvas2dContextLike {
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  font: string;
  lineWidth: number;
  textBaseline: CanvasTextBaseline;
  textAlign: CanvasTextAlign;
  save(): void;
  restore(): void;
  beginPath(): void;
  rect(x: number, y: number, w: number, h: number): void;
  clip(): void;
  arc(x: number, y: number, r: number, startAngle: number, endAngle: number): void;
  fill(): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  strokeRect(x: number, y: number, w: number, h: number): void;
  drawImage(
    image: CanvasImageSource,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): void;
  measureText(text: string): { readonly width: number };
  fillText(text: string, x: number, y: number): void;
}

export interface OgCanvasLike {
  width: number;
  height: number;
  getContext(contextId: '2d'): OgCanvas2dContextLike | null;
  toBlob?(callback: (blob: Blob | null) => void, type?: string, quality?: number): void;
}

export interface StageOgComposeOptions {
  readonly displayName: string;
  readonly handle: string;
  readonly showFooterBadge: boolean;
  readonly heroPosterImage?: CanvasImageSource | null;
  readonly heroPosterWidth?: number;
  readonly heroPosterHeight?: number;
}

export interface RenderStageOgImageOptions extends StageOgComposeOptions {
  readonly createCanvas?: (width: number, height: number) => OgCanvasLike;
}

export interface RenderStageOgImageResult {
  readonly blob: Blob;
  readonly mimeType: 'image/webp' | 'image/png';
  readonly width: number;
  readonly height: number;
}

function drawCoverHalf(
  ctx: OgCanvas2dContextLike,
  image: CanvasImageSource | null | undefined,
  srcW: number,
  srcH: number,
): void {
  if (!image || !Number.isFinite(srcW) || !Number.isFinite(srcH) || srcW <= 0 || srcH <= 0) {
    ctx.fillStyle = OG_PANEL_BG;
    ctx.fillRect(0, 0, SPLIT_X, STAGE_OG_HEIGHT);
    ctx.strokeStyle = OG_BORDER;
    ctx.lineWidth = 2;
    ctx.strokeRect(48, 56, 504, 518);
    ctx.fillStyle = OG_ACCENT;
    ctx.beginPath();
    ctx.arc(300, 315, 22, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  const targetAspect = SPLIT_X / STAGE_OG_HEIGHT;
  const sourceAspect = srcW / srcH;
  const cropW = sourceAspect > targetAspect ? srcH * targetAspect : srcW;
  const cropH = sourceAspect > targetAspect ? srcH : srcW / targetAspect;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, SPLIT_X, STAGE_OG_HEIGHT);
  ctx.clip();
  ctx.drawImage(image, (srcW - cropW) / 2, (srcH - cropH) / 2, cropW, cropH, 0, 0, SPLIT_X, STAGE_OG_HEIGHT);
  ctx.restore();
}

function truncateByCodePoints(ctx: OgCanvas2dContextLike, text: string, maxWidth: number): string {
  const chars = Array.from(text);
  if (chars.length <= 1 || ctx.measureText(text).width <= maxWidth) return text;
  while (chars.length > 1 && ctx.measureText(`${chars.join('')}…`).width > maxWidth) {
    chars.pop();
  }
  return `${chars.join('')}…`;
}

function fitTwoLines(ctx: OgCanvas2dContextLike, rawText: string, maxWidth: number): string[] {
  const words = rawText.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return ['VibeStage'];
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else if (lines.length === 0 && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
      break;
    }
  }
  if (current) lines.push(current);

  const out = lines.slice(0, 2);
  const lastIdx = out.length - 1;
  out[lastIdx] = truncateByCodePoints(ctx, out[lastIdx] ?? '', maxWidth);
  return out;
}

function drawFittedHandle(ctx: OgCanvas2dContextLike, rawHandle: string, y: number): void {
  const text = `@${rawHandle.trim().replace(/^@+/, '').toLowerCase()}`.slice(0, 31);
  ctx.fillStyle = OG_TEXT_SECONDARY;
  for (const size of HANDLE_FONT_SIZES) {
    ctx.font = `500 ${size}px 'JetBrains Mono Variable', 'JetBrains Mono', monospace`;
    if (ctx.measureText(text).width <= SAFE_WIDTH) {
      ctx.fillText(text, SAFE_LEFT, y);
      return;
    }
  }
  ctx.fillText(truncateByCodePoints(ctx, text, SAFE_WIDTH), SAFE_LEFT, y);
}

// Dựng ảnh chia sẻ OpenGraph 1200x630 bằng Canvas 2D thuần (0 KB Three.js, SPEC-007, SPEC-008, DC §8.1).
export function composeStageOgCanvas(
  canvas: OgCanvasLike,
  ctx: OgCanvas2dContextLike,
  options: StageOgComposeOptions,
): void {
  canvas.width = STAGE_OG_WIDTH;
  canvas.height = STAGE_OG_HEIGHT;
  ctx.fillStyle = OG_BG;
  ctx.fillRect(0, 0, STAGE_OG_WIDTH, STAGE_OG_HEIGHT);
  drawCoverHalf(ctx, options.heroPosterImage, options.heroPosterWidth ?? 0, options.heroPosterHeight ?? 0);
  ctx.fillStyle = OG_BORDER;
  ctx.fillRect(SPLIT_X, 0, 1, STAGE_OG_HEIGHT);

  const cleanName = options.displayName.trim() || 'VibeStage Creator';
  const headlineSize = Array.from(cleanName).length > 24 ? 44 : 56;
  const lineStep = headlineSize === 44 ? 54 : 68;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = OG_TEXT_PRIMARY;
  ctx.font = `700 ${headlineSize}px 'Inter Variable', Inter, sans-serif`;
  const nameLines = fitTwoLines(ctx, cleanName, SAFE_WIDTH);
  const topY = nameLines.length > 1 ? 186 : 214;
  nameLines.forEach((line, idx) => ctx.fillText(line, SAFE_LEFT, topY + idx * lineStep));
  drawFittedHandle(ctx, options.handle, topY + nameLines.length * lineStep + 18);

  if (options.showFooterBadge) {
    ctx.fillStyle = OG_ACCENT;
    ctx.beginPath();
    ctx.arc(SAFE_LEFT + 7, 540, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = OG_TEXT_SECONDARY;
    ctx.font = "500 20px 'Inter Variable', Inter, sans-serif";
    ctx.fillText('Made with VibeStage', SAFE_LEFT + 24, 528);
  }
}

function encodeCanvasBlob(
  canvas: OgCanvasLike,
  mimeType: 'image/webp' | 'image/png',
  quality?: number,
): Promise<Blob | null> {
  if (typeof canvas.toBlob !== 'function') return Promise.resolve(null);
  return new Promise((resolve) => canvas.toBlob!((blob) => resolve(blob), mimeType, quality));
}

function createDefaultCanvas(width: number, height: number): OgCanvasLike {
  if (typeof document === 'undefined') {
    throw new Error('Không tìm thấy môi trường DOM để tạo Canvas 2D cho ảnh OpenGraph.');
  }
  const el = document.createElement('canvas');
  el.width = width;
  el.height = height;
  return el as unknown as OgCanvasLike;
}

// Xuất ảnh OpenGraph 1200x630 <= 300KB ưu tiên WebP hạ chất lượng dần và fallback PNG (SPEC-007, DC §8.1).
export async function renderStageOgImage(
  options: RenderStageOgImageOptions,
): Promise<RenderStageOgImageResult> {
  try {
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      await document.fonts.ready;
    }
  } catch {
    // Bỏ qua nếu môi trường không hỗ trợ FontFaceSet.
  }

  const canvas = (options.createCanvas ?? createDefaultCanvas)(STAGE_OG_WIDTH, STAGE_OG_HEIGHT);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không thể khởi tạo ngữ cảnh Canvas 2D cho ảnh OpenGraph.');

  composeStageOgCanvas(canvas, ctx, options);

  let lastWebp: Blob | null = null;
  for (const quality of WEBP_QUALITY_STEPS) {
    const blob = await encodeCanvasBlob(canvas, 'image/webp', quality);
    if (!blob || blob.size === 0) continue;
    // WebKit/Safari không hỗ trợ WebP sẽ âm thầm trả Blob image/png -> thoát ngay sau 1 lần gọi.
    if (blob.type && blob.type !== 'image/webp') {
      return { blob, mimeType: 'image/png', width: STAGE_OG_WIDTH, height: STAGE_OG_HEIGHT };
    }
    lastWebp = blob;
    if (blob.size <= MAX_STAGE_OG_BYTES) {
      return { blob, mimeType: 'image/webp', width: STAGE_OG_WIDTH, height: STAGE_OG_HEIGHT };
    }
  }
  if (lastWebp) {
    return { blob: lastWebp, mimeType: 'image/webp', width: STAGE_OG_WIDTH, height: STAGE_OG_HEIGHT };
  }

  const pngBlob = await encodeCanvasBlob(canvas, 'image/png');
  if (!pngBlob || pngBlob.size === 0) {
    throw new Error('Không thể mã hóa ảnh OpenGraph sang WebP hoặc PNG.');
  }
  return { blob: pngBlob, mimeType: 'image/png', width: STAGE_OG_WIDTH, height: STAGE_OG_HEIGHT };
}
