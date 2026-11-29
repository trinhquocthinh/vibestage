import type {
  MediaStoragePort,
  PutMediaObjectInput,
  StoredMediaObject,
} from '../application/ports/mediaStoragePort.js';

// Adapter Cloudflare R2 hiện thực MediaStoragePort cho ScenePoster và tệp ảnh công khai.
export function createR2MediaStorage(bucket: R2Bucket): MediaStoragePort {
  return {
    async putObject(input: PutMediaObjectInput): Promise<void> {
      await bucket.put(input.key, input.bytes, {
        httpMetadata: {
          contentType: input.contentType,
        },
      });
    },

    async getObject(key: string): Promise<StoredMediaObject | null> {
      const object = await bucket.get(key);
      if (!object) {
        return null;
      }

      return {
        key: object.key,
        body: object.body,
        contentType: object.httpMetadata?.contentType ?? '',
        etag: object.httpEtag,
        size: object.size,
      };
    },

    async deleteObject(key: string): Promise<void> {
      await bucket.delete(key);
    },
  };
}
