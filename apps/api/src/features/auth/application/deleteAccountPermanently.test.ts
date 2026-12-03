import { ERROR_CODE } from '@vibestage/contracts';
import { describe, expect, it, vi } from 'vitest';
import { deleteAccountPermanently } from './deleteAccountPermanently.js';
import type {
  AccountLifecycleRepositoryPort,
  AccountMediaCleanupPort,
} from './ports/accountLifecyclePort.js';

function createMocks(callOrder: string[] = []) {
  const repo: AccountLifecycleRepositoryPort = {
    loadAccountExportSnapshot: vi.fn(async () => null),
    listOwnedR2KeySources: vi.fn(async () => {
      callOrder.push('listR2');
      return {
        stageOgPosterR2Key: 'og/prf_a.png',
        scenePosterR2Keys: ['posters/s1.png'],
        mediaAssetR2Keys: ['media/m1.png', 'media/m2.webp'],
      };
    }),
    hardDeleteAccountAtomically: vi.fn(async () => {
      callOrder.push('deleteD1');
      return true;
    }),
  };
  const mediaCleanup: AccountMediaCleanupPort = {
    deleteObjects: vi.fn(async () => {
      callOrder.push('deleteR2');
    }),
  };
  return { repo, mediaCleanup };
}

describe('deleteAccountPermanently (E5-S2-T1, SPEC-014, BR-044, TC-040)', () => {
  it('chặn 422 ERR_DELETE_CONFIRMATION_MISMATCH và không đụng D1/R2 khi chuỗi xác nhận sai', async () => {
    const { repo, mediaCleanup } = createMocks();
    await expect(
      deleteAccountPermanently(
        { userId: 'usr_a', confirmationText: 'DELETE ' },
        { accountLifecycleRepository: repo, mediaCleanup },
      ),
    ).rejects.toMatchObject({ httpStatus: 422, code: ERROR_CODE.ERR_DELETE_CONFIRMATION_MISMATCH });
    expect(repo.listOwnedR2KeySources).not.toHaveBeenCalled();
    expect(repo.hardDeleteAccountAtomically).not.toHaveBeenCalled();
    expect(mediaCleanup.deleteObjects).not.toHaveBeenCalled();
  });

  it('xóa R2 TRƯỚC khi xóa cứng D1 với actor_key u:<userId> và trả { deleted: true }', async () => {
    const order: string[] = [];
    const { repo, mediaCleanup } = createMocks(order);
    const res = await deleteAccountPermanently(
      { userId: 'usr_a', confirmationText: 'DELETE' },
      { accountLifecycleRepository: repo, mediaCleanup },
    );

    expect(res).toEqual({ deleted: true });
    expect(order).toEqual(['listR2', 'deleteR2', 'deleteD1']);
    expect(repo.hardDeleteAccountAtomically).toHaveBeenCalledWith('usr_a', 'u:usr_a');
    expect(mediaCleanup.deleteObjects).toHaveBeenCalledWith([
      'og/prf_a.png',
      'posters/s1.png',
      'media/m1.png',
      'media/m2.webp',
    ]);
  });

  it('ném 401 ERR_UNAUTHORIZED và không xóa R2/D1 nếu tài khoản không tồn tại ngay ở bước listOwnedR2KeySources', async () => {
    const { repo, mediaCleanup } = createMocks();
    vi.mocked(repo.listOwnedR2KeySources).mockResolvedValueOnce(null);
    await expect(
      deleteAccountPermanently(
        { userId: 'usr_missing', confirmationText: 'DELETE' },
        { accountLifecycleRepository: repo, mediaCleanup },
      ),
    ).rejects.toMatchObject({ httpStatus: 401, code: ERROR_CODE.ERR_UNAUTHORIZED });
    expect(mediaCleanup.deleteObjects).not.toHaveBeenCalled();
    expect(repo.hardDeleteAccountAtomically).not.toHaveBeenCalled();
  });

  it('không nuốt lỗi R2 và KHÔNG xóa cứng D1 nếu xóa R2 thất bại để user có thể thử lại an toàn', async () => {
    const { repo, mediaCleanup } = createMocks();
    vi.mocked(mediaCleanup.deleteObjects).mockRejectedValueOnce(new Error('R2 temporary outage'));

    await expect(
      deleteAccountPermanently(
        { userId: 'usr_a', confirmationText: 'DELETE' },
        { accountLifecycleRepository: repo, mediaCleanup },
      ),
    ).rejects.toThrow('R2 temporary outage');
    expect(repo.hardDeleteAccountAtomically).not.toHaveBeenCalled();
  });
});
