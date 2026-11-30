import { readFile } from 'node:fs/promises';
import type { Download, Page } from '@playwright/test';
import { unzipSync } from 'fflate';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const IHDR_TAG = [0x49, 0x48, 0x44, 0x52] as const;
const PKZIP_LOCAL_MAGIC = [0x50, 0x4b, 0x03, 0x04] as const;

export interface PngDimensions {
  readonly width: number;
  readonly height: number;
}

export interface CarouselZipSlideEntry extends PngDimensions {
  readonly name: string;
  readonly bytes: Uint8Array;
}

export interface RenderedSlidePixelMetrics extends PngDimensions {
  readonly centerNonBgRatio: number;
  readonly centerBrightPixelCount: number;
  readonly badgeRegionBrightPixels: number;
}

function hasMagicAt(bytes: Uint8Array, offset: number, magic: readonly number[]): boolean {
  if (bytes.length < offset + magic.length) return false;
  return magic.every((expected, idx) => bytes[offset + idx] === expected);
}

// Đọc toàn bộ byte tệp tải xuống từ Playwright Download và đảm bảo không rỗng.
export async function readDownloadBytes(download: Download): Promise<Uint8Array> {
  const filePath = await download.path();
  if (!filePath) {
    throw new Error('Không lấy được đường dẫn tệp tạm từ sự kiện download.');
  }
  const buffer = await readFile(filePath);
  if (buffer.byteLength === 0) {
    throw new Error(`Tệp tải xuống rỗng: ${download.suggestedFilename()}`);
  }
  return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
}

// Kiểm tra chữ ký PNG chuẩn và đọc kích thước từ chunk IHDR (byte 16..23 big-endian).
export function parsePngDimensions(bytes: Uint8Array): PngDimensions {
  if (bytes.byteLength < 24 || !hasMagicAt(bytes, 0, PNG_SIGNATURE)) {
    throw new Error('Dữ liệu không có chữ ký PNG hợp lệ (89 50 4E 47 0D 0A 1A 0A).');
  }
  if (!hasMagicAt(bytes, 12, IHDR_TAG)) {
    throw new Error('Thiếu chunk IHDR tại byte 12..15 của tệp PNG.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return {
    width: view.getUint32(16, false),
    height: view.getUint32(20, false),
  };
}

// Kiểm tra magic PKZIP và giải nén danh sách trang PNG đã sắp xếp theo tên tệp.
export function inspectCarouselZip(zipBytes: Uint8Array): readonly CarouselZipSlideEntry[] {
  if (!hasMagicAt(zipBytes, 0, PKZIP_LOCAL_MAGIC)) {
    throw new Error('Tệp Carousel ZIP không có chữ ký PKZIP hợp lệ (50 4B 03 04).');
  }
  const entries = unzipSync(zipBytes);
  return Object.keys(entries)
    .sort((left, right) => left.localeCompare(right))
    .map((name) => {
      const bytes = entries[name]!;
      const dims = parsePngDimensions(bytes);
      return { name, bytes, width: dims.width, height: dims.height };
    });
}

async function analyzePngPixelsInBrowser(base64Png: string): Promise<RenderedSlidePixelMetrics> {
  const bytes = Uint8Array.from(atob(base64Png), (char) => char.charCodeAt(0));
  const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
  const canvas = Object.assign(document.createElement('canvas'), {
    width: bitmap.width,
    height: bitmap.height,
  });
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    throw new Error('Không tạo được ngữ cảnh Canvas 2D để kiểm tra pixel PNG.');
  }
  ctx.drawImage(bitmap, 0, 0);
  const { width, height } = bitmap;
  bitmap.close();
  const { data } = ctx.getImageData(0, 0, width, height);
  const bgDiff = (i: number) =>
    Math.max(Math.abs(data[i]! - 9), Math.abs(data[i + 1]! - 9), Math.abs(data[i + 2]! - 11));
  let centerTotal = 0;
  let centerNonBg = 0;
  let centerBrightPixelCount = 0;
  for (let y = Math.floor(height * 0.2); y < Math.ceil(height * 0.76); y += 1) {
    for (let x = Math.floor(width * 0.22); x < Math.ceil(width * 0.78); x += 1) {
      const i = (y * width + x) * 4;
      centerTotal += 1;
      if (bgDiff(i) > 18) centerNonBg += 1;
      if (data[i]! > 180 || data[i + 1]! > 180 || data[i + 2]! > 180) centerBrightPixelCount += 1;
    }
  }
  let badgeRegionBrightPixels = 0;
  for (let y = Math.max(0, height - 96); y < Math.max(0, height - 20); y += 1) {
    for (let x = Math.max(0, width - 360); x < Math.max(0, width - 20); x += 1) {
      if (bgDiff((y * width + x) * 4) > 32) badgeRegionBrightPixels += 1;
    }
  }
  return {
    width,
    height,
    centerNonBgRatio: centerTotal > 0 ? centerNonBg / centerTotal : 0,
    centerBrightPixelCount,
    badgeRegionBrightPixels,
  };
}

// Giải mã PNG trong trình duyệt để đo vùng cảnh chính và nhãn góc "Made with VibeStage".
export async function inspectRenderedSlidePixels(
  page: Page,
  pngBytes: Uint8Array,
): Promise<RenderedSlidePixelMetrics> {
  const base64Png = Buffer.from(pngBytes.buffer, pngBytes.byteOffset, pngBytes.byteLength).toString('base64');
  return page.evaluate(analyzePngPixelsInBrowser, base64Png);
}
