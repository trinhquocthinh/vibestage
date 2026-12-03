import type { AccountDataExportDto } from '@vibestage/contracts';
import type { OwnedR2KeySources } from '../../domain/accountDeletionPolicy.js';

export type AccountExportSnapshot = Omit<AccountDataExportDto, 'exportedAt'>;

// Port truy vấn bản xuất dữ liệu & xóa cứng toàn bộ bản ghi D1 thuộc chủ tài khoản (SPEC-014, BR-043, BR-044).
export interface AccountLifecycleRepositoryPort {
  loadAccountExportSnapshot(userId: string): Promise<AccountExportSnapshot | null>;
  listOwnedR2KeySources(userId: string): Promise<OwnedR2KeySources | null>;
  hardDeleteAccountAtomically(userId: string, quotaActorKey: string): Promise<boolean>;
}

// Port dọn dẹp R2 tách riêng khỏi MediaStoragePort để hỗ trợ xóa theo lô <= 1000 object.
export interface AccountMediaCleanupPort {
  deleteObjects(keys: readonly string[]): Promise<void>;
}
