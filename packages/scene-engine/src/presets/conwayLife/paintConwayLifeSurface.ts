import type {
  Canvas2dContextLike,
  CanvasSurfaceLike,
  ConwayLifeParams,
} from '../../types/sceneEngineTypes.js';
import { drawWrappedText } from '../shared/drawWrappedText.js';
import type { ConwayBoardSnapshot } from './conwayAutomaton.js';

function paintCellularMatrix(ctx: Canvas2dContextLike, board: ConwayBoardSnapshot, cellColor: string): void {
  const pitch = 26;
  const originX = 64;
  const originY = 68;

  for (let row = 0; row < board.rows; row += 1) {
    const base = row * board.cols;
    const py = originY + row * pitch;
    for (let col = 0; col < board.cols; col += 1) {
      const idx = base + col;
      const px = originX + col * pitch;
      if ((board.cells[idx] ?? 0) === 1) {
        const age = board.ages[idx] ?? 1;
        ctx.fillStyle = age <= 1 ? cellColor : age <= 4 ? `${cellColor}B8` : `${cellColor}6E`;
        ctx.fillRect(px, py, 19, 19);
      } else {
        ctx.fillStyle = '#141418';
        ctx.fillRect(px + 6, py + 6, 7, 7);
      }
    }
  }
}

function paintEditorialCardOverlay(
  ctx: Canvas2dContextLike,
  width: number,
  board: ConwayBoardSnapshot,
  params: ConwayLifeParams,
): void {
  const cardX = 56;
  const cardY = 760;
  const cardW = width - 112;
  const cardH = 364;

  ctx.fillStyle = 'rgba(9, 9, 11, 0.90)';
  ctx.fillRect(cardX, cardY, cardW, cardH);

  ctx.strokeStyle = '#27272A';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cardX, cardY);
  ctx.lineTo(cardX + cardW, cardY);
  ctx.lineTo(cardX + cardW, cardY + cardH);
  ctx.lineTo(cardX, cardY + cardH);
  ctx.closePath?.();
  ctx.stroke();

  ctx.fillStyle = params.cellColor;
  ctx.fillRect(cardX, cardY, 128, 6);

  ctx.fillStyle = '#A1A1AA';
  ctx.font = '600 22px "JetBrains Mono Variable", "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText(params.statusTag.toUpperCase(), cardX + 36, cardY + 52);
  ctx.fillText(`GEN ${String(board.generation).padStart(3, '0')}`, cardX + cardW - 156, cardY + 52);

  ctx.fillStyle = '#FAFAFA';
  ctx.font = '800 58px "Plus Jakarta Sans Variable", "Plus Jakarta Sans", sans-serif';
  ctx.textBaseline = 'top';
  drawWrappedText(ctx, params.headline, {
    x: cardX + 36,
    y: cardY + 110,
    maxWidth: cardW - 72,
    lineHeight: 72,
    maxLines: 3,
  });
}

// Vẽ lưới tế bào Conway 32×40 kèm thẻ tiêu đề nền mờ lên texture sRGB của phiến kính 3D.
export function paintConwayLifeSurface(
  canvas: CanvasSurfaceLike,
  board: ConwayBoardSnapshot,
  params: ConwayLifeParams,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = '#09090B';
  ctx.fillRect(0, 0, w, h);

  const aura = ctx.createRadialGradient(w * 0.5, h * 0.34, 24, w * 0.5, h * 0.34, w * 0.65);
  aura.addColorStop(0, `${params.cellColor}26`);
  aura.addColorStop(1, 'rgba(9, 9, 11, 0)');
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, w, h);

  paintCellularMatrix(ctx, board, params.cellColor);
  paintEditorialCardOverlay(ctx, w, board, params);
}
