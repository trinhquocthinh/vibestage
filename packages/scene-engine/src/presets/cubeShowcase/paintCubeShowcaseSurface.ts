import type {
  Canvas2dContextLike,
  CanvasSurfaceLike,
  CubeShowcaseParams,
} from '../../types/sceneEngineTypes.js';
import { drawWrappedText } from '../shared/drawWrappedText.js';

function beginFaceCanvas(canvas: CanvasSurfaceLike, accentColor: string) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const { width, height } = canvas;
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#141419');
  bg.addColorStop(0.55, '#0D0D11');
  bg.addColorStop(1, '#09090B');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  const glow = ctx.createRadialGradient(
    width * 0.22,
    height * 0.18,
    12,
    width * 0.22,
    height * 0.18,
    width * 0.72,
  );
  glow.addColorStop(0, `${accentColor}30`);
  glow.addColorStop(1, 'rgba(9, 9, 11, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);
  return { ctx, width, height };
}

function drawCornerMarks(
  ctx: Canvas2dContextLike,
  width: number,
  height: number,
  inset: number,
  arm: number,
  color: string,
) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  const corners: readonly [number, number, number, number][] = [
    [inset, inset, 1, 1],
    [width - inset, inset, -1, 1],
    [inset, height - inset, 1, -1],
    [width - inset, height - inset, -1, -1],
  ];
  for (const [cx, cy, sx, sy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + sy * arm);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + sx * arm, cy);
    ctx.stroke();
  }
}

function fitBadgeLine(ctx: Canvas2dContextLike, raw: string, maxWidth: number): string {
  const cleaned = raw.trim().toUpperCase();
  if (!cleaned || ctx.measureText(cleaned).width <= maxWidth) return cleaned;
  let cut = cleaned.length;
  while (cut > 1 && ctx.measureText(`${cleaned.slice(0, cut)}…`).width > maxWidth) {
    cut -= 1;
  }
  return `${cleaned.slice(0, cut)}…`;
}

// Vẽ mặt trước (+Z, 768x768) của khối 3D: khung tín hiệu góc, tiêu đề chính xuống dòng và thanh thông số.
export function paintCubeFrontFace(canvas: CanvasSurfaceLike, params: CubeShowcaseParams): void {
  const surface = beginFaceCanvas(canvas, params.accentColor);
  if (!surface) return;
  const { ctx, width, height } = surface;
  drawCornerMarks(ctx, width, height, 46, 38, params.accentColor);

  ctx.fillStyle = params.accentColor;
  ctx.fillRect(72, 92, 54, 8);
  ctx.fillStyle = '#A1A1AA';
  ctx.font = '600 22px "JetBrains Mono Variable", "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText('FACE // 01 · PRIMARY', 142, 96);

  ctx.fillStyle = '#FAFAFA';
  ctx.font = '800 72px "Plus Jakarta Sans Variable", "Plus Jakarta Sans", sans-serif';
  ctx.textBaseline = 'top';
  drawWrappedText(ctx, params.primaryTitle.toUpperCase(), {
    x: 72,
    y: 210,
    maxWidth: width - 144,
    lineHeight: 88,
    maxLines: 4,
  });

  ctx.fillStyle = '#27272A';
  ctx.fillRect(72, height - 136, width - 144, 4);
  ctx.fillStyle = params.accentColor;
  ctx.fillRect(72, height - 136, Math.round((width - 144) * 0.48), 4);

  ctx.fillStyle = '#A1A1AA';
  ctx.font = '500 20px "JetBrains Mono Variable", "JetBrains Mono", monospace';
  ctx.fillText('STAGE.CUBE // INTERACTIVE PRO', 72, height - 108);
}

// Vẽ mặt phải (+X, 768x768) của khối 3D: khung viền kỹ thuật, chỉ số phụ và thanh nhấn màu tín hiệu.
export function paintCubeRightFace(canvas: CanvasSurfaceLike, params: CubeShowcaseParams): void {
  const surface = beginFaceCanvas(canvas, params.accentColor);
  if (!surface) return;
  const { ctx, width, height } = surface;

  ctx.strokeStyle = '#3F3F46';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(52, 52);
  ctx.lineTo(width - 52, 52);
  ctx.lineTo(width - 52, height - 52);
  ctx.lineTo(52, height - 52);
  ctx.closePath?.();
  ctx.stroke();

  ctx.fillStyle = '#A1A1AA';
  ctx.font = '600 22px "JetBrains Mono Variable", "JetBrains Mono", monospace';
  ctx.textBaseline = 'top';
  ctx.fillText('TELEMETRY // +X AXIS', 84, 96);

  ctx.fillStyle = '#FAFAFA';
  ctx.font = '800 78px "Plus Jakarta Sans Variable", "Plus Jakarta Sans", sans-serif';
  drawWrappedText(ctx, params.secondaryMetric.toUpperCase(), {
    x: 84,
    y: 256,
    maxWidth: width - 168,
    lineHeight: 92,
    maxLines: 3,
  });

  ctx.fillStyle = params.accentColor;
  ctx.fillRect(84, height - 152, 196, 10);
  ctx.fillStyle = '#3F3F46';
  ctx.fillRect(298, height - 149, width - 382, 4);
}

// Vẽ mặt trên (+Y, 768x768) của khối 3D: tâm thước ngắm, vòng tròn đồng tâm và nhãn phiên bản an toàn lề.
export function paintCubeTopFace(canvas: CanvasSurfaceLike, params: CubeShowcaseParams): void {
  const surface = beginFaceCanvas(canvas, params.accentColor);
  if (!surface) return;
  const { ctx, width, height } = surface;
  const cx = width * 0.5;
  const cy = height * 0.42;

  ctx.strokeStyle = 'rgba(250, 250, 250, 0.22)';
  ctx.lineWidth = 2;
  for (const radius of [96, 172, 244]) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.strokeStyle = params.accentColor;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - 204, cy);
  ctx.lineTo(cx + 204, cy);
  ctx.moveTo(cx, cy - 204);
  ctx.lineTo(cx, cy + 204);
  ctx.stroke();

  ctx.fillStyle = params.accentColor;
  ctx.beginPath();
  ctx.arc(cx, cy, 10, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FAFAFA';
  ctx.font = '700 30px "JetBrains Mono Variable", "JetBrains Mono", monospace';
  ctx.textBaseline = 'top';
  ctx.fillText(fitBadgeLine(ctx, params.topBadge, width - 144), 72, height - 118);
}

// Vẽ mặt cấu trúc tối (-X, -Y, -Z, 512x512): lưới tọa độ obsidian và viền khung mảnh.
export function paintCubeStructuralFace(canvas: CanvasSurfaceLike, accentColor: string): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const { width, height } = canvas;
  ctx.fillStyle = '#09090B';
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = '#1F1F24';
  ctx.lineWidth = 1.5;
  const step = Math.max(32, Math.round(width / 8));
  for (let pos = step; pos < width; pos += step) {
    ctx.beginPath();
    ctx.moveTo(pos, 24);
    ctx.lineTo(pos, height - 24);
    ctx.stroke();
  }
  for (let pos = step; pos < height; pos += step) {
    ctx.beginPath();
    ctx.moveTo(24, pos);
    ctx.lineTo(width - 24, pos);
    ctx.stroke();
  }

  ctx.strokeStyle = `${accentColor}80`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(24, 24);
  ctx.lineTo(width - 24, 24);
  ctx.lineTo(width - 24, height - 24);
  ctx.lineTo(24, height - 24);
  ctx.closePath?.();
  ctx.stroke();
}
