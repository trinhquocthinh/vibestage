import { ERROR_CODE } from '@vibestage/contracts';
import { AppError } from '@api/shared/errors/AppError.js';
import type { MediaStoragePort, StoredMediaObject } from './ports/mediaStoragePort.js';

const SAFE_MEDIA_KEY_REGEX = /^[a-zA-Z0-9._/-]{1,256}$/;
const ALLOWED_PUBLIC_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);

function isSafeMediaKey(key: string): boolean {
  if (!SAFE_MEDIA_KEY_REGEX.test(key)) {
    return false;
  }
  if (key.startsWith('/') || key.endsWith('/')) {
    return false;
  }
  if (key.includes('..') || key.includes('//') || key.includes('\\') || key.includes('\0')) {
    return false;
  }
  return true;
}

// Use case đọc tệp ảnh công khai qua /media/* với kiểm tra khóa an toàn và MIME hợp lệ.
export async function readPublicMediaObject(
  rawKey: string,
  mediaStorage: MediaStoragePort,
): Promise<StoredMediaObject> {
  if (!isSafeMediaKey(rawKey)) {
    throw new AppError(ERROR_CODE.ERR_NOT_FOUND, 404, 'The requested media asset does not exist.');
  }

  const stored = await mediaStorage.getObject(rawKey);
  if (!stored || !ALLOWED_PUBLIC_IMAGE_MIMES.has(stored.contentType)) {
    throw new AppError(ERROR_CODE.ERR_NOT_FOUND, 404, 'The requested media asset does not exist.');
  }

  return stored;
}
