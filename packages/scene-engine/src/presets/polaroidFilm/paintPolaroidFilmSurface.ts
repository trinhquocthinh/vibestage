import type {
  Canvas2dContextLike,
  CanvasSurfaceLike,
  PolaroidFilmParams,
} from '../../types/sceneEngineTypes.js';

function fitSingleLineText(ctx: Canvas2dContextLike, rawText: string, maxWidth: number): string {
  const text = rawText.trim();
  if (!text || ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = '…';
  let end = text.length;
  while (end > 1 && ctx.measureText(`${text.slice(0, end)}${ellipsis}`).width > maxWidth) {
    end -= 1;
  }
  return `${text.slice(0, end)}${ellipsis}`;
}

// Vẽ bức ảnh phim tự sinh 100% (sạch bản quyền BR-004) làm texture mặt ảnh Polaroid.
export function paintPolaroidPhotoArtwork(canvas: CanvasSurfaceLike, params: PolaroidFilmParams): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const { width, height } = canvas;
  const sky = ctx.createLinearGradient(0, 0, width, height);
  sky.addColorStop(0, '#13131A');
  sky.addColorStop(0.55, '#1D1A21');
  sky.addColorStop(1, '#0C0C10');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  const orb = ctx.createRadialGradient(
    width * 0.54,
    height * 0.44,
    18,
    width * 0.54,
    height * 0.44,
    width * 0.42,
  );
  orb.addColorStop(0, '#FAFAFA');
  orb.addColorStop(0.28, params.filmTint);
  orb.addColorStop(1, 'rgba(19, 19, 26, 0)');
  ctx.fillStyle = orb;
  ctx.fillRect(0, 0, width, height);

  // Đường chân trời kiến trúc tối giản dùng các phương thức chuẩn Canvas2dContextLike.
  ctx.fillStyle = '#09090B';
  ctx.beginPath();
  ctx.moveTo(0, height * 0.72);
  ctx.lineTo(width * 0.34, height * 0.56);
  ctx.lineTo(width * 0.62, height * 0.65);
  ctx.lineTo(width, height * 0.52);
  ctx.lineTo(width, height);
  ctx.lineTo(0, height);
  ctx.closePath?.();
  ctx.fill();

  ctx.strokeStyle = 'rgba(250, 250, 250, 0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(width * 0.14, height * 0.84);
  ctx.lineTo(width * 0.86, height * 0.84);
  ctx.stroke();
}

// Vẽ dải lề giấy trắng phía dưới khung Polaroid gồm chú thích, dấu ngày và chấm màu nhũ tương.
export function paintPolaroidPaperMargin(canvas: CanvasSurfaceLike, params: PolaroidFilmParams): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const { width, height } = canvas;
  ctx.fillStyle = '#F4F4F0';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#09090B';
  ctx.font = '600 32px "Plus Jakarta Sans Variable", "Plus Jakarta Sans", sans-serif';
  ctx.textBaseline = 'top';
  ctx.fillText(fitSingleLineText(ctx, params.caption.slice(0, 44), width - 72), 36, 26);

  ctx.fillStyle = '#52525B';
  ctx.font = '500 20px "JetBrains Mono Variable", "JetBrains Mono", monospace';
  ctx.fillText(params.dateStamp.toUpperCase(), 36, 84);

  ctx.fillStyle = params.filmTint;
  ctx.beginPath();
  ctx.arc(width - 46, 94, 7, 0, Math.PI * 2);
  ctx.fill();
}
