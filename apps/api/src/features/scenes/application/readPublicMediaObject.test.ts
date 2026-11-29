import { ERROR_CODE } from '@vibestage/contracts';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '@api/shared/errors/AppError.js';
import type { MediaStoragePort, StoredMediaObject } from './ports/mediaStoragePort.js';
import { readPublicMediaObject } from './readPublicMediaObject.js';

function createStoredObject(overrides: Partial<StoredMediaObject> = {}): StoredMediaObject {
  return {
    key: 'posters/scn_01/abc123.webp',
    body: new Uint8Array([1, 2, 3]).buffer,
    contentType: 'image/webp',
    etag: '"etag-123"',
    size: 3,
    ...overrides,
  };
}

describe('readPublicMediaObject (/media/*)', () => {
  it('chặn key rỗng, path traversal (..), dấu //, \\, \\0 và dấu / ở đầu hoặc cuối', async () => {
    const mediaStorage: MediaStoragePort = {
      putObject: vi.fn(),
      getObject: vi.fn(),
      deleteObject: vi.fn(),
    };

    const invalidKeys = [
      '',
      '/posters/scn_01/a.webp',
      'posters/scn_01/a.webp/',
      '../secret.webp',
      'posters/../secret.webp',
      'posters//scn_01/a.webp',
      'posters\\scn_01\\a.webp',
      'posters/scn_01/a\0.webp',
    ];

    for (const invalidKey of invalidKeys) {
      await expect(readPublicMediaObject(invalidKey, mediaStorage)).rejects.toMatchObject({
        code: ERROR_CODE.ERR_NOT_FOUND,
        httpStatus: 404,
      });
    }
    expect(mediaStorage.getObject).not.toHaveBeenCalled();
  });

  it('từ chối object mang MIME không phải ảnh (chống XSS qua text/html hoặc SVG)', async () => {
    const mediaStorage: MediaStoragePort = {
      putObject: vi.fn(),
      getObject: vi
        .fn()
        .mockResolvedValueOnce(createStoredObject({ contentType: 'text/html' }))
        .mockResolvedValueOnce(createStoredObject({ contentType: 'image/svg+xml' })),
      deleteObject: vi.fn(),
    };

    await expect(readPublicMediaObject('posters/scn_01/bad.html', mediaStorage)).rejects.toThrow(AppError);
    await expect(readPublicMediaObject('posters/scn_01/bad.svg', mediaStorage)).rejects.toMatchObject({
      code: ERROR_CODE.ERR_NOT_FOUND,
      httpStatus: 404,
    });
  });

  it('trả về object ảnh hợp lệ khi key an toàn và MIME thuộc image/png | image/jpeg | image/webp', async () => {
    const stored = createStoredObject({ contentType: 'image/webp' });
    const mediaStorage: MediaStoragePort = {
      putObject: vi.fn(),
      getObject: vi.fn().mockResolvedValue(stored),
      deleteObject: vi.fn(),
    };

    const result = await readPublicMediaObject('posters/scn_01/abc123.webp', mediaStorage);
    expect(result).toEqual(stored);
  });
});
