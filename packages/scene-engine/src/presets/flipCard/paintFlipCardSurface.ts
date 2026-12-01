import type { Canvas2dContextLike, CanvasSurfaceLike, FlipCardParams } from '../../types/sceneEngineTypes.js';
import { drawWrappedText } from '../shared/drawWrappedText.js';

function extractMonogramInitials(profileName: string): string {
  const words = profileName
    .split(/[^a-zA-Z0-9\p{L}]+/u)
    .map((w) => w.trim())
    .filter((w) => w.length > 0);
  if (words.length === 0) return 'VS';
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return `${words[0]![0]}${words[1]![0]}`.toUpperCase();
}

function drawCardFrameCorners(ctx: Canvas2dContextLike, w: number, h: number, accentColor: string): void {
  ctx.strokeStyle = '#3F3F46';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(44, 44);
  ctx.lineTo(w - 44, 44);
  ctx.lineTo(w - 44, h - 44);
  ctx.lineTo(44, h - 44);
  ctx.closePath?.();
  ctx.stroke();

  ctx.fillStyle = accentColor;
  ctx.fillRect(44, 44, 84, 8);
  ctx.fillRect(w - 128, h - 52, 84, 8);
}

// Vẽ mặt trước thẻ hồ sơ 3D gồm huy hiệu monogram tròn, vai trò và tên thành viên.
export function paintFlipCardFront(canvas: CanvasSurfaceLike, params: FlipCardParams): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const { width, height } = canvas;
  ctx.fillStyle = '#0B0B0F';
  ctx.fillRect(0, 0, width, height);

  const glow = ctx.createRadialGradient(width * 0.5, 290, 20, width * 0.5, 290, 320);
  glow.addColorStop(0, `${params.accentColor}29`);
  glow.addColorStop(1, 'rgba(11, 11, 15, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  drawCardFrameCorners(ctx, width, height, params.accentColor);

  ctx.strokeStyle = params.accentColor;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(width * 0.5, 290, 108, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#14141B';
  ctx.beginPath();
  ctx.arc(width * 0.5, 290, 88, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FAFAFA';
  ctx.font = '800 58px "Plus Jakarta Sans Variable", "Plus Jakarta Sans", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(extractMonogramInitials(params.profileName), width * 0.5 - 42, 292);

  ctx.fillStyle = params.accentColor;
  ctx.font = '600 22px "JetBrains Mono Variable", "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText(params.frontRole.toUpperCase(), 80, 480);

  ctx.fillStyle = '#FAFAFA';
  ctx.font = '800 66px "Plus Jakarta Sans Variable", "Plus Jakarta Sans", sans-serif';
  ctx.textBaseline = 'top';
  drawWrappedText(ctx, params.profileName, {
    x: 80,
    y: 536,
    maxWidth: width - 160,
    lineHeight: 80,
    maxLines: 3,
  });

  ctx.fillStyle = '#A1A1AA';
  ctx.font = '500 22px "JetBrains Mono Variable", "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText('01 // FRONT IDENTITY', 80, height - 104);
}

// Vẽ mặt sau thẻ hồ sơ 3D gồm thông điệp hợp tác, nhãn kỹ năng & chỉ số trạng thái.
export function paintFlipCardBack(canvas: CanvasSurfaceLike, params: FlipCardParams): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const { width, height } = canvas;
  ctx.fillStyle = '#0F1016';
  ctx.fillRect(0, 0, width, height);

  const band = ctx.createLinearGradient(0, 0, width, height);
  band.addColorStop(0, `${params.accentColor}26`);
  band.addColorStop(1, 'rgba(15, 16, 22, 0)');
  ctx.fillStyle = band;
  ctx.fillRect(0, 0, width, height);

  drawCardFrameCorners(ctx, width, height, params.accentColor);

  const trackWidths = [0.82, 0.64, 0.91] as const;
  trackWidths.forEach((ratio, idx) => {
    const y = 170 + idx * 54;
    ctx.fillStyle = '#1E202B';
    ctx.fillRect(80, y, width - 160, 18);
    ctx.fillStyle = params.accentColor;
    ctx.fillRect(80, y, Math.round((width - 160) * ratio), 18);
  });

  ctx.fillStyle = '#FAFAFA';
  ctx.font = '800 64px "Plus Jakarta Sans Variable", "Plus Jakarta Sans", sans-serif';
  ctx.textBaseline = 'top';
  drawWrappedText(ctx, params.backHeadline, {
    x: 80,
    y: 396,
    maxWidth: width - 160,
    lineHeight: 78,
    maxLines: 3,
  });

  ctx.fillStyle = '#18181F';
  ctx.fillRect(80, 720, width - 160, 82);
  ctx.fillStyle = params.accentColor;
  ctx.fillRect(80, 720, 8, 82);

  ctx.fillStyle = '#E4E4E7';
  ctx.font = '600 24px "JetBrains Mono Variable", "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText(params.backTag.toUpperCase(), 110, 762);

  ctx.fillStyle = '#A1A1AA';
  ctx.font = '500 22px "JetBrains Mono Variable", "JetBrains Mono", monospace';
  ctx.fillText('02 // BACK DOSSIER', 80, height - 104);
}
