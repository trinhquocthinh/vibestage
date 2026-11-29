// Kết xuất ảnh tĩnh 4:5 (1080×1350) và ScenePoster (960×720) kèm nhãn CornerSignature trên Canvas 2D.

export interface ExportFrameOptions {
  readonly sourceCanvas: HTMLCanvasElement;
  readonly width: number;
  readonly height: number;
  readonly headline?: string;
  readonly showCornerSignature?: boolean;
  readonly mimeType?: 'image/png' | 'image/webp';
  readonly quality?: number;
}

export function composeSocialCardCanvas(options: ExportFrameOptions): HTMLCanvasElement {
  const { sourceCanvas, width, height, showCornerSignature = true } = options;
  const output = document.createElement('canvas');
  output.width = width;
  output.height = height;
  const ctx = output.getContext('2d');
  if (!ctx) {
    throw new Error('Không khởi tạo được ngữ cảnh Canvas 2D để kết xuất ảnh.');
  }

  ctx.fillStyle = '#09090B';
  ctx.fillRect(0, 0, width, height);
  drawCoverImage(ctx, sourceCanvas, width, height);

  if (showCornerSignature) {
    drawCornerSignatureBadge(ctx, width, height);
  }
  return output;
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  targetW: number,
  targetH: number,
): void {
  const srcRatio = source.width / Math.max(1, source.height);
  const dstRatio = targetW / targetH;
  let drawW = targetW;
  let drawH = targetH;
  let offsetX = 0;
  let offsetY = 0;

  if (srcRatio > dstRatio) {
    drawW = targetH * srcRatio;
    offsetX = (targetW - drawW) / 2;
  } else {
    drawH = targetW / srcRatio;
    offsetY = (targetH - drawH) / 2;
  }
  ctx.drawImage(source, offsetX, offsetY, drawW, drawH);
}

// Vẽ nhãn nhận diện góc tinh tế platform_badge ("Made with VibeStage"), không dùng steganography (BR-022, BR-024).
export function drawCornerSignatureBadge(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
): void {
  const scale = canvasWidth / 1080;
  const padX = Math.round(18 * scale);
  const badgeH = Math.round(40 * scale);
  const margin = Math.round(36 * scale);
  const dotRadius = Math.round(4.5 * scale);
  const fontSize = Math.round(16 * scale);
  const label = 'Made with VibeStage';

  ctx.save();
  ctx.font = `600 ${fontSize}px "Inter Variable", "Inter", system-ui, sans-serif`;
  const textWidth = ctx.measureText(label).width;
  const badgeW = Math.round(padX * 2 + dotRadius * 2 + 10 * scale + textWidth);
  const x = canvasWidth - margin - badgeW;
  const y = canvasHeight - margin - badgeH;

  drawRoundedRect(ctx, x, y, badgeW, badgeH, badgeH / 2);
  ctx.fillStyle = 'rgba(17, 17, 20, 0.88)';
  ctx.fill();
  ctx.lineWidth = Math.max(1, 1.5 * scale);
  ctx.strokeStyle = '#27272A';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(x + padX + dotRadius, y + badgeH / 2, dotRadius, 0, Math.PI * 2);
  ctx.fillStyle = '#FF5500';
  ctx.fill();

  ctx.fillStyle = '#FAFAFA';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + padX + dotRadius * 2 + 10 * scale, y + badgeH / 2 + scale * 0.5);
  ctx.restore();
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.closePath();
}

export async function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: 'image/png' | 'image/webp' = 'image/png',
  quality = 0.94,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Trình duyệt không xuất được dữ liệu ảnh từ Canvas.'));
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality,
    );
  });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
