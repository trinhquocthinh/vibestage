import type { Canvas2dContextLike } from '../../types/sceneEngineTypes.js';

interface DrawWrappedTextOptions {
  readonly x: number;
  readonly y: number;
  readonly maxWidth: number;
  readonly lineHeight: number;
  readonly maxLines: number;
}

function splitOversizedToken(ctx: Canvas2dContextLike, token: string, maxWidth: number): string[] {
  if (ctx.measureText(token).width <= maxWidth) return [token];
  const chunks: string[] = [];
  let current = '';
  for (const ch of token) {
    const next = `${current}${ch}`;
    if (ctx.measureText(next).width > maxWidth && current) {
      chunks.push(current);
      current = ch;
    } else {
      current = next;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

// Ngắt dòng văn bản tự động theo độ rộng tối đa trên ngữ cảnh Canvas 2D dùng chung (kể cả từ đơn dài).
export function drawWrappedText(
  ctx: Canvas2dContextLike,
  text: string,
  options: DrawWrappedTextOptions,
): void {
  const { x, y, maxWidth, lineHeight, maxLines } = options;
  if (maxLines <= 0) return;

  const words = text
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .flatMap((token) => splitOversizedToken(ctx, token, maxWidth));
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
