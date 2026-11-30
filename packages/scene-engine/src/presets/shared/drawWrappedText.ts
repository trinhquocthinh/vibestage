import type { Canvas2dContextLike } from '../../types/sceneEngineTypes.js';

interface DrawWrappedTextOptions {
  readonly x: number;
  readonly y: number;
  readonly maxWidth: number;
  readonly lineHeight: number;
  readonly maxLines: number;
}

// Ngắt dòng văn bản tự động theo độ rộng tối đa trên ngữ cảnh Canvas 2D dùng chung.
export function drawWrappedText(
  ctx: Canvas2dContextLike,
  text: string,
  options: DrawWrappedTextOptions,
): void {
  const { x, y, maxWidth, lineHeight, maxLines } = options;
  if (maxLines <= 0) return;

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
