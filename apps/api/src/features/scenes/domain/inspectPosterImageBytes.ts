import { AppError, ERROR_CODE } from '@api/shared/errors/AppError.js';

// Trần dung lượng mặc định của ảnh poster tĩnh: 5 MB (BR-007, BR-012).
export const MAX_POSTER_BYTES = 5_242_880;
const MAX_IMAGE_DIMENSION = 8192;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export interface InspectedPosterImage {
  readonly mimeType: 'image/png' | 'image/webp';
  readonly extension: 'png' | 'webp';
  readonly byteSize: number;
  readonly width: number;
  readonly height: number;
}

function readAscii4(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(
    bytes[offset] ?? 0,
    bytes[offset + 1] ?? 0,
    bytes[offset + 2] ?? 0,
    bytes[offset + 3] ?? 0,
  );
}

function isValidDimensions(width: number, height: number): boolean {
  return width > 0 && height > 0 && width <= MAX_IMAGE_DIMENSION && height <= MAX_IMAGE_DIMENSION;
}

function inspectPngDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.byteLength < 24) {
    return null;
  }
  for (let i = 0; i < PNG_SIGNATURE.length; i += 1) {
    if (bytes[i] !== PNG_SIGNATURE[i]) {
      return null;
    }
  }
  if (readAscii4(bytes, 12) !== 'IHDR') {
    return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  return isValidDimensions(width, height) ? { width, height } : null;
}

function inspectWebpDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.byteLength < 25 || readAscii4(bytes, 0) !== 'RIFF' || readAscii4(bytes, 8) !== 'WEBP') {
    return null;
  }
  const chunkType = readAscii4(bytes, 12);
  let width = 0;
  let height = 0;

  if (chunkType === 'VP8X' && bytes.byteLength >= 30) {
    width = 1 + ((bytes[24] ?? 0) | ((bytes[25] ?? 0) << 8) | ((bytes[26] ?? 0) << 16));
    height = 1 + ((bytes[27] ?? 0) | ((bytes[28] ?? 0) << 8) | ((bytes[29] ?? 0) << 16));
  } else if (chunkType === 'VP8L' && bytes.byteLength >= 25 && bytes[20] === 0x2f) {
    const bits =
      (bytes[21] ?? 0) | ((bytes[22] ?? 0) << 8) | ((bytes[23] ?? 0) << 16) | ((bytes[24] ?? 0) << 24);
    width = (bits & 0x3fff) + 1;
    height = ((bits >>> 14) & 0x3fff) + 1;
  } else if (
    chunkType === 'VP8 ' &&
    bytes.byteLength >= 30 &&
    bytes[23] === 0x9d &&
    bytes[24] === 0x01 &&
    bytes[25] === 0x2a
  ) {
    width = ((bytes[26] ?? 0) | ((bytes[27] ?? 0) << 8)) & 0x3fff;
    height = ((bytes[28] ?? 0) | ((bytes[29] ?? 0) << 8)) & 0x3fff;
  } else {
    return null;
  }

  return isValidDimensions(width, height) ? { width, height } : null;
}

// Kiểm tra byte đầu thực tế (magic bytes) và kích thước ảnh PNG/WebP của ScenePoster (BR-007, BR-008).
export function inspectPosterImageBytes(
  bytes: Uint8Array,
  maxBytes: number = MAX_POSTER_BYTES,
): InspectedPosterImage {
  if (bytes.byteLength <= 0) {
    throw new AppError(
      ERROR_CODE.ERR_POSTER_REQUIRED,
      422,
      'A static preview poster is required before publishing a scene.',
    );
  }
  if (bytes.byteLength > maxBytes) {
    throw new AppError(
      ERROR_CODE.ERR_MEDIA_TOO_LARGE,
      413,
      'Uploaded image exceeds the maximum allowed size.',
    );
  }

  const png = inspectPngDimensions(bytes);
  if (png) {
    return {
      mimeType: 'image/png',
      extension: 'png',
      byteSize: bytes.byteLength,
      width: png.width,
      height: png.height,
    };
  }

  const webp = inspectWebpDimensions(bytes);
  if (webp) {
    return {
      mimeType: 'image/webp',
      extension: 'webp',
      byteSize: bytes.byteLength,
      width: webp.width,
      height: webp.height,
    };
  }

  throw new AppError(
    ERROR_CODE.ERR_UNSUPPORTED_MEDIA_TYPE,
    415,
    'Only valid PNG, JPEG, or WebP images are supported.',
  );
}
