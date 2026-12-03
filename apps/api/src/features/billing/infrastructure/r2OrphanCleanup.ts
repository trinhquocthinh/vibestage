import type { OrphanR2StoragePort, R2ListPageResult } from '../application/ports/stateCleanupPort.js';

const R2_LIST_LIMIT = 1_000;
const R2_DELETE_CHUNK_SIZE = 1_000;

// Adapter R2 phân trang liệt kê & xóa theo lô <= 1000 object cho Cron dọn tệp mồ côi (TR-4, TC-057).
export function createR2OrphanCleanup(bucket: R2Bucket): OrphanR2StoragePort {
  return {
    async listObjectsPage(cursor?: string): Promise<R2ListPageResult> {
      const listed = await bucket.list({
        limit: R2_LIST_LIMIT,
        ...(cursor ? { cursor } : {}),
      });
      const objects = listed.objects.map((obj) => ({
        key: obj.key,
        uploadedMs: obj.uploaded.getTime(),
      }));
      if (listed.truncated) {
        return { objects, truncated: true, cursor: listed.cursor };
      }
      return { objects, truncated: false };
    },
    async deleteObjects(keys: readonly string[]): Promise<void> {
      for (let i = 0; i < keys.length; i += R2_DELETE_CHUNK_SIZE) {
        const chunk = keys.slice(i, i + R2_DELETE_CHUNK_SIZE);
        if (chunk.length > 0) {
          await bucket.delete(chunk);
        }
      }
    },
  };
}
