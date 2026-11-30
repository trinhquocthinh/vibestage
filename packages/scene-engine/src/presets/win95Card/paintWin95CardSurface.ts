import type {
  Canvas2dContextLike,
  CanvasSurfaceLike,
  Win95CardParams,
} from '../../types/sceneEngineTypes.js';
import { drawWrappedText } from '../shared/drawWrappedText.js';

function drawBevelFrame(
  ctx: Canvas2dContextLike,
  x: number,
  y: number,
  w: number,
  h: number,
  sunken: boolean,
): void {
  const outerLight = sunken ? '#808080' : '#FFFFFF';
  const innerLight = sunken ? '#09090B' : '#DFDFDF';
  const outerDark = sunken ? '#FFFFFF' : '#09090B';
  const innerDark = sunken ? '#DFDFDF' : '#808080';

  ctx.fillStyle = outerLight;
  ctx.fillRect(x, y, w, 4);
  ctx.fillRect(x, y, 4, h);
  ctx.fillStyle = outerDark;
  ctx.fillRect(x, y + h - 4, w, 4);
  ctx.fillRect(x + w - 4, y, 4, h);

  ctx.fillStyle = innerLight;
  ctx.fillRect(x + 4, y + 4, w - 8, 3);
  ctx.fillRect(x + 4, y + 4, 3, h - 8);
  ctx.fillStyle = innerDark;
  ctx.fillRect(x + 4, y + h - 7, w - 8, 3);
  ctx.fillRect(x + w - 7, y + 4, 3, h - 8);
}

function fitControlText(ctx: Canvas2dContextLike, raw: string, maxWidth: number): string {
  const clean = raw.trim();
  if (!clean || ctx.measureText(clean).width <= maxWidth) return clean;
  let end = clean.length;
  while (end > 1 && ctx.measureText(`${clean.slice(0, end)}…`).width > maxWidth) {
    end -= 1;
  }
  return `${clean.slice(0, end)}…`;
}

function drawTitleBarControls(ctx: Canvas2dContextLike, barRight: number, barTop: number): void {
  const size = 44;
  const gap = 8;
  const startX = barRight - size * 3 - gap * 2 - 12;
  const topY = barTop + 10;

  for (let i = 0; i < 3; i += 1) {
    const bx = startX + i * (size + gap);
    ctx.fillStyle = '#C0C0C0';
    ctx.fillRect(bx, topY, size, size);
    drawBevelFrame(ctx, bx, topY, size, size, false);

    ctx.strokeStyle = '#09090B';
    ctx.lineWidth = 3;
    ctx.beginPath();
    if (i === 0) {
      ctx.moveTo(bx + 12, topY + 31);
      ctx.lineTo(bx + 32, topY + 31);
    } else if (i === 1) {
      ctx.moveTo(bx + 12, topY + 13);
      ctx.lineTo(bx + 32, topY + 13);
      ctx.lineTo(bx + 32, topY + 31);
      ctx.lineTo(bx + 12, topY + 31);
      ctx.closePath?.();
    } else {
      ctx.moveTo(bx + 13, topY + 13);
      ctx.lineTo(bx + 31, topY + 31);
      ctx.moveTo(bx + 31, topY + 13);
      ctx.lineTo(bx + 13, topY + 31);
    }
    ctx.stroke();
  }
}

function drawRetroDialogGlyph(ctx: Canvas2dContextLike, cx: number, cy: number, accentColor: string): void {
  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.arc(cx, cy, 52, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#09090B';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 52, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(cx - 7, cy - 28, 14, 14);
  ctx.fillRect(cx - 7, cy - 6, 14, 34);
}

// Vẽ bề mặt hộp thoại Win95 chuẩn 960x792 chỉ dùng Canvas2dContextLike + drawWrappedText.
export function paintWin95CardSurface(canvas: CanvasSurfaceLike, params: Win95CardParams): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const { width, height } = canvas;
  ctx.fillStyle = '#C0C0C0';
  ctx.fillRect(0, 0, width, height);
  drawBevelFrame(ctx, 0, 0, width, height, false);

  // Thanh tiêu đề màu titleBarColor kèm nút [ _ ][ □ ][ × ]
  const barX = 16;
  const barY = 16;
  const barW = width - 32;
  const barH = 64;
  ctx.fillStyle = params.titleBarColor;
  ctx.fillRect(barX, barY, barW, barH);
  drawTitleBarControls(ctx, barX + barW, barY);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 28px "JetBrains Mono Variable", "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText(fitControlText(ctx, params.windowTitle, barW - 210), barX + 22, barY + barH / 2);

  // Vùng nội dung lún (sunken dialog well) + biểu tượng hình học retro + thông điệp ngắt dòng
  const wellX = 36;
  const wellY = 112;
  const wellW = width - 72;
  const wellH = height - 310;
  ctx.fillStyle = '#EFEFE8';
  ctx.fillRect(wellX, wellY, wellW, wellH);
  drawBevelFrame(ctx, wellX, wellY, wellW, wellH, true);

  drawRetroDialogGlyph(ctx, wellX + 94, wellY + 124, params.titleBarColor);

  ctx.fillStyle = '#111114';
  ctx.font = '700 38px "Plus Jakarta Sans Variable", "Plus Jakarta Sans", sans-serif';
  ctx.textBaseline = 'top';
  drawWrappedText(ctx, params.dialogMessage, {
    x: wellX + 178,
    y: wellY + 62,
    maxWidth: wellW - 214,
    lineHeight: 54,
    maxLines: 5,
  });

  // Nút CTA nổi phong cách Win95 ở chân hộp thoại
  const btnW = 360;
  const btnH = 82;
  const btnX = Math.round((width - btnW) / 2);
  const btnY = height - 156;
  ctx.fillStyle = '#C0C0C0';
  ctx.fillRect(btnX, btnY, btnW, btnH);
  drawBevelFrame(ctx, btnX, btnY, btnW, btnH, false);

  ctx.fillStyle = '#09090B';
  ctx.font = '700 28px "JetBrains Mono Variable", "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';
  const label = fitControlText(ctx, params.ctaLabel.toUpperCase(), btnW - 44);
  const labelW = ctx.measureText(label).width;
  ctx.fillText(label, btnX + Math.max(20, (btnW - labelW) / 2), btnY + btnH / 2);

  // Thanh trạng thái hệ thống phía đáy cửa sổ
  ctx.fillStyle = '#52525B';
  ctx.font = '600 18px "JetBrains Mono Variable", "JetBrains Mono", monospace';
  ctx.textBaseline = 'top';
  ctx.fillText(`CRT SCANLINE ${Math.round(params.crtScanline * 100)}%`, 36, height - 48);
}
