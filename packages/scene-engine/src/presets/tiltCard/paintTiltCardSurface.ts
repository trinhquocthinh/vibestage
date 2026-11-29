import type { Canvas2dContextLike, CanvasSurfaceLike, TiltCardParams } from '../../types/sceneEngineTypes.js';

function paintCardBackdrop(
  ctx: Canvas2dContextLike,
  width: number,
  height: number,
  accentColor: string,
): void {
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, '#141418');
  grad.addColorStop(0.55, '#0D0D10');
  grad.addColorStop(1, '#18181D');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
  ctx.lineWidth = 1;
  for (let x = 64; x < width; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 64; y < height; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  const glow = ctx.createRadialGradient(
    width * 0.82,
    height * 0.2,
    16,
    width * 0.82,
    height * 0.2,
    width * 0.6,
  );
  glow.addColorStop(0, `${accentColor}44`);
  glow.addColorStop(1, 'rgba(9, 9, 11, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);
}

function drawWrappedHeadline(
  ctx: Canvas2dContextLike,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number,
): void {
  const words = text.trim().split(/\s+/).filter(Boolean);
  let line = '';
  let lineIndex = 0;

  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && line) {
      ctx.fillText(line, x, y + lineIndex * lineHeight);
      line = word;
      lineIndex += 1;
      if (lineIndex >= maxLines) {
        return;
      }
    } else {
      line = candidate;
    }
  }
  if (line && lineIndex < maxLines) {
    ctx.fillText(line, x, y + lineIndex * lineHeight);
  }
}

// Vẽ bề mặt thẻ kính 2D dùng làm texture sRGB cho mặt trước của 3D Tilt Card.
export function paintTiltCardSurface(canvas: CanvasSurfaceLike, params: TiltCardParams): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const { width, height } = canvas;
  paintCardBackdrop(ctx, width, height, params.accentColor);

  ctx.fillStyle = params.accentColor;
  ctx.beginPath();
  ctx.arc(82, 98, 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#A1A1AA';
  ctx.font = '600 22px "JetBrains Mono Variable", "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText(params.roleTag.toUpperCase(), 106, 99);

  ctx.fillStyle = '#FAFAFA';
  ctx.font = '700 68px "Plus Jakarta Sans Variable", "Plus Jakarta Sans", sans-serif';
  ctx.textBaseline = 'top';
  drawWrappedHeadline(ctx, params.headline, 72, 220, width - 144, 80, 4);

  ctx.strokeStyle = '#27272A';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(72, height - 148);
  ctx.lineTo(width - 72, height - 148);
  ctx.stroke();

  ctx.fillStyle = '#A1A1AA';
  ctx.font = '500 22px "JetBrains Mono Variable", "JetBrains Mono", monospace';
  ctx.fillText('SCENE // 3D GLASS TILT', 72, height - 110);
  ctx.fillStyle = params.accentColor;
  ctx.fillText(`LUX ${params.lightIntensity.toFixed(2)}`, width - 210, height - 110);
}
