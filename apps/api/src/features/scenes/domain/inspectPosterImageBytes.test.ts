import { ERROR_CODE } from '@vibestage/contracts';
import { describe, expect, it } from 'vitest';
import { AppError } from '@api/shared/errors/AppError.js';
import { inspectPosterImageBytes, MAX_POSTER_BYTES } from './inspectPosterImageBytes.js';

function createValidPngBytes(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(32);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  // Độ dài chunk IHDR = 13 và tên chunk 'IHDR'
  bytes.set([0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52], 8);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  return bytes;
}

function createValidWebpVp8xBytes(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(32);
  // RIFF....WEBPVP8X
  bytes.set([0x52, 0x49, 0x46, 0x46, 0x18, 0x00, 0x00, 0x00], 0);
  bytes.set([0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x58], 8);
  const wMinus1 = width - 1;
  const hMinus1 = height - 1;
  bytes[24] = wMinus1 & 0xff;
  bytes[25] = (wMinus1 >> 8) & 0xff;
  bytes[26] = (wMinus1 >> 16) & 0xff;
  bytes[27] = hMinus1 & 0xff;
  bytes[28] = (hMinus1 >> 8) & 0xff;
  bytes[29] = (hMinus1 >> 16) & 0xff;
  return bytes;
}

function createValidWebpVp8lBytes(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(28);
  bytes.set([0x52, 0x49, 0x46, 0x46, 0x14, 0x00, 0x00, 0x00], 0);
  bytes.set([0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x4c], 8);
  bytes[20] = 0x2f;
  const packed = ((width - 1) & 0x3fff) | (((height - 1) & 0x3fff) << 14);
  bytes[21] = packed & 0xff;
  bytes[22] = (packed >> 8) & 0xff;
  bytes[23] = (packed >> 16) & 0xff;
  bytes[24] = (packed >> 24) & 0xff;
  return bytes;
}

function createValidWebpVp8Bytes(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(32);
  bytes.set([0x52, 0x49, 0x46, 0x46, 0x18, 0x00, 0x00, 0x00], 0);
  bytes.set([0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20], 8);
  bytes.set([0x9d, 0x01, 0x2a], 23);
  bytes[26] = width & 0xff;
  bytes[27] = (width >> 8) & 0x3f;
  bytes[28] = height & 0xff;
  bytes[29] = (height >> 8) & 0x3f;
  return bytes;
}

describe('inspectPosterImageBytes (BR-007, BR-008, SPEC-006)', () => {
  it('nhận diện chính xác ảnh PNG thật qua magic bytes và đọc kích thước width/height', () => {
    const result = inspectPosterImageBytes(createValidPngBytes(1200, 630));
    expect(result).toEqual({
      mimeType: 'image/png',
      extension: 'png',
      byteSize: 32,
      width: 1200,
      height: 630,
    });
  });

  it('nhận diện chính xác ảnh WebP (VP8X, VP8L, VP8) qua magic bytes và kích thước', () => {
    expect(inspectPosterImageBytes(createValidWebpVp8xBytes(1080, 1350))).toMatchObject({
      mimeType: 'image/webp',
      extension: 'webp',
      width: 1080,
      height: 1350,
    });
    expect(inspectPosterImageBytes(createValidWebpVp8lBytes(800, 600))).toMatchObject({
      mimeType: 'image/webp',
      width: 800,
      height: 600,
    });
    expect(inspectPosterImageBytes(createValidWebpVp8Bytes(640, 480))).toMatchObject({
      mimeType: 'image/webp',
      width: 640,
      height: 480,
    });
  });

  it('từ chối bộ đệm rỗng (<= 0 byte) bằng ERR_POSTER_REQUIRED và quá 5MB bằng ERR_MEDIA_TOO_LARGE', () => {
    expect(() => inspectPosterImageBytes(new Uint8Array(0))).toThrowError(AppError);
    try {
      inspectPosterImageBytes(new Uint8Array(0));
    } catch (error) {
      expect((error as AppError).code).toBe(ERROR_CODE.ERR_POSTER_REQUIRED);
      expect((error as AppError).httpStatus).toBe(422);
    }

    const oversized = new Uint8Array(MAX_POSTER_BYTES + 1);
    try {
      inspectPosterImageBytes(oversized);
      expect.fail('Kỳ vọng ném lỗi ERR_MEDIA_TOO_LARGE.');
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe(ERROR_CODE.ERR_MEDIA_TOO_LARGE);
      expect((error as AppError).httpStatus).toBe(413);
    }
  });

  it('từ chối tệp HTML giả mạo ảnh bằng ERR_UNSUPPORTED_MEDIA_TYPE (415)', () => {
    const htmlPayload = new TextEncoder().encode('<!doctype html><script>alert(1)</script>');
    try {
      inspectPosterImageBytes(htmlPayload);
      expect.fail('Kỳ vọng từ chối tệp HTML giả mạo ảnh.');
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe(ERROR_CODE.ERR_UNSUPPORTED_MEDIA_TYPE);
      expect((error as AppError).httpStatus).toBe(415);
    }
  });
});
