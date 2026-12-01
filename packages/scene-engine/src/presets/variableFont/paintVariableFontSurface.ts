import type {
  Canvas2dContextLike,
  CanvasSurfaceLike,
  VariableFontParams,
} from '../../types/sceneEngineTypes.js';

const CASCADE_FACTORS = [0.2, 0.6, 1.0, 0.6, 0.2] as const;

function fitDisplayPhraseFontSize(
  ctx: Canvas2dContextLike,
  phrase: string,
  weight: number,
  maxWidth: number,
): number {
  let size = 94;
  while (size > 40) {
    ctx.font = `${weight} ${size}px "Inter Variable", "Inter", sans-serif`;
    if (ctx.measureText(phrase).width <= maxWidth) return size;
    size -= 6;
  }
  return size;
}

function drawCalibrationGrid(ctx: Canvas2dContextLike, width: number, height: number): void {
  ctx.strokeStyle = '#27272A';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(52, 136);
  ctx.lineTo(width - 52, 136);
  ctx.moveTo(52, height - 156);
  ctx.lineTo(width - 52, height - 156);
  ctx.stroke();

  for (let tick = 0; tick <= 8; tick += 1) {
    const x = 52 + ((width - 104) / 8) * tick;
    ctx.beginPath();
    ctx.moveTo(x, 128);
    ctx.lineTo(x, 144);
    ctx.stroke();
  }
}

function paintSpecimenBackdrop(ctx: Canvas2dContextLike, w: number, h: number, inkColor: string): void {
  const wash = ctx.createLinearGradient(0, 0, w, h);
  wash.addColorStop(0, `${inkColor}22`);
  wash.addColorStop(0.55, 'rgba(9, 9, 11, 0)');
  wash.addColorStop(1, `${inkColor}18`);
  ctx.fillStyle = '#09090B';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, w, h);
  drawCalibrationGrid(ctx, w, h);
}

// Vẽ bảng thử Variable Font 5 hàng nội suy độ đậm trực tiếp lên texture sRGB của dải chữ động.
export function paintVariableFontSurface(canvas: CanvasSurfaceLike, params: VariableFontParams): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const { width, height } = canvas;
  paintSpecimenBackdrop(ctx, width, height, params.inkColor);

  ctx.fillStyle = params.inkColor;
  ctx.fillRect(52, 74, 28, 12);
  ctx.fillStyle = '#D4D4D8';
  ctx.font = '600 22px "JetBrains Mono Variable", "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText(params.axisCaption.toUpperCase(), 96, 80);

  const phrase = params.displayPhrase.trim() ? params.displayPhrase.toUpperCase() : 'VARIABLE';
  const minWeight = Math.max(100, Math.round(params.weightAxis - params.weightContrast * 600));
  const rowTextMaxWidth = width - 216;
  const startY = 230;
  const rowStep = 172;

  CASCADE_FACTORS.forEach((factor, index) => {
    const rowWeight = Math.min(
      900,
      Math.max(100, Math.round(minWeight + factor * (params.weightAxis - minWeight))),
    );
    const y = startY + index * rowStep;
    const isApex = index === 2;

    ctx.fillStyle = isApex ? params.inkColor : '#71717A';
    ctx.font = '600 20px "JetBrains Mono Variable", "JetBrains Mono", monospace';
    ctx.textBaseline = 'middle';
    ctx.fillText(`W${rowWeight}`, 52, y);

    if (isApex) {
      ctx.fillStyle = `${params.inkColor}1F`;
      ctx.fillRect(156, y - 56, width - 208, 112);
      ctx.fillStyle = params.inkColor;
      ctx.fillRect(156, y - 56, 8, 112);
    }

    const fontSize = fitDisplayPhraseFontSize(ctx, phrase, rowWeight, rowTextMaxWidth);
    ctx.fillStyle = isApex ? '#FAFAFA' : index === 1 || index === 3 ? '#D4D4D8' : '#71717A';
    ctx.font = `${rowWeight} ${fontSize}px "Inter Variable", "Inter", sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.fillText(phrase, 184, y);
  });

  const footerText = `WGHT ${Math.round(params.weightAxis)} · CONTRAST ${Math.round(params.weightContrast * 100)}% · WAVE ${Math.round(params.waveAmplitude * 100)}%`;
  ctx.fillStyle = '#A1A1AA';
  ctx.font = '500 22px "JetBrains Mono Variable", "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText(footerText, 52, height - 96);

  ctx.fillStyle = params.inkColor;
  ctx.fillRect(width - 172, height - 102, 120, 10);
}
