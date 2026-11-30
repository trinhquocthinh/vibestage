import type { CanvasSurfaceLike, GlitchTypeParams } from '../../types/sceneEngineTypes.js';
import { drawWrappedText } from '../shared/drawWrappedText.js';

// Vẽ bề mặt typography 2D dùng làm texture sRGB cho mẫu Glitch Kinetic Type.
export function paintGlitchTypeSurface(canvas: CanvasSurfaceLike, params: GlitchTypeParams): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const { width, height } = canvas;
  ctx.fillStyle = '#09090B';
  ctx.fillRect(0, 0, width, height);

  // Vệt sáng nền nhẹ theo màu tín hiệu giúp chữ nổi khối trên nền tối.
  const halo = ctx.createRadialGradient(
    width * 0.5,
    height * 0.48,
    30,
    width * 0.5,
    height * 0.48,
    width * 0.62,
  );
  halo.addColorStop(0, `${params.accentColor}26`);
  halo.addColorStop(1, 'rgba(9, 9, 11, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, width, height);

  // Khung thước đo phòng thu dựng bằng đường path chuẩn Canvas2dContextLike.
  ctx.strokeStyle = '#3F3F46';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(56, 56);
  ctx.lineTo(width - 56, 56);
  ctx.lineTo(width - 56, height - 56);
  ctx.lineTo(56, height - 56);
  ctx.closePath?.();
  ctx.stroke();

  ctx.fillStyle = params.accentColor;
  ctx.fillRect(88, 96, 34, 8);
  ctx.fillStyle = '#A1A1AA';
  ctx.font = '600 24px "JetBrains Mono Variable", "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText(params.monoTag.toUpperCase(), 142, 100);

  ctx.fillStyle = '#FAFAFA';
  ctx.font = '800 112px "Plus Jakarta Sans Variable", "Plus Jakarta Sans", sans-serif';
  ctx.textBaseline = 'top';
  drawWrappedText(ctx, params.statement.toUpperCase(), {
    x: 88,
    y: 300,
    maxWidth: width - 176,
    lineHeight: 128,
    maxLines: 4,
  });

  ctx.fillStyle = params.accentColor;
  ctx.fillRect(88, 860, 140, 4);
  ctx.fillStyle = '#27272A';
  ctx.fillRect(244, 860, width - 332, 2);

  ctx.fillStyle = '#A1A1AA';
  ctx.font = '500 22px "JetBrains Mono Variable", "JetBrains Mono", monospace';
  ctx.fillText('GLITCH.SHADER // 1080×1350', 88, height - 130);
}
