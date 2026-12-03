import type { AccountMediaCleanupPort } from '../application/ports/accountLifecyclePort.js';

// Adapter R2 xóa theo lô (<= 1000 object/lượt) dành riêng cho luồng xóa cứng tài khoản (BR-044, TC-040).
export function createR2AccountMediaCleanup(bucket: R2Bucket): AccountMediaCleanupPort {
  return {
    async deleteObjects(keys: readonly string[]): Promise<void> {
      if (keys.length === 0) return;
      await bucket.delete([...keys]);
    },
  };
}
