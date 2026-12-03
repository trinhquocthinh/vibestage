import { ERROR_CODE } from '@vibestage/contracts';
import { describe, expect, it } from 'vitest';
import { assertDeleteConfirmation, chunkR2Keys, collectUniqueOwnedR2Keys } from './accountDeletionPolicy.js';

describe('accountDeletionPolicy (E5-S2-T1, SPEC-014, BR-044, TC-040)', () => {
  it('chỉ chấp nhận đúng chuỗi "DELETE" tuyệt đối và ném 422 ERR_DELETE_CONFIRMATION_MISMATCH với mọi biến thể sai', () => {
    expect(() => assertDeleteConfirmation('DELETE')).not.toThrow();

    for (const bad of ['', 'delete', 'Delete', 'DELETE ', ' DELETE', 'CONFIRM']) {
      expect(() => assertDeleteConfirmation(bad)).toThrowError(
        expect.objectContaining({
          httpStatus: 422,
          code: ERROR_CODE.ERR_DELETE_CONFIRMATION_MISMATCH,
        }),
      );
    }
  });

  it('gom đủ R2 keys thuộc sở hữu user (ogPoster, scenePosters, mediaAssets), loại rỗng/trùng và chia chunk <= 1000', () => {
    const keys = collectUniqueOwnedR2Keys({
      stageOgPosterR2Key: 'og/prf_a.png',
      scenePosterR2Keys: ['posters/s1.png', '  ', 'og/prf_a.png', 'posters/s2.png'],
      mediaAssetR2Keys: ['media/m1.webp', 'posters/s1.png', 'media/m2.png'],
    });
    expect(keys).toEqual([
      'og/prf_a.png',
      'posters/s1.png',
      'posters/s2.png',
      'media/m1.webp',
      'media/m2.png',
    ]);

    expect(chunkR2Keys([], 1000)).toEqual([]);
    expect(chunkR2Keys(['k1', 'k2', 'k3', 'k4', 'k5'], 2)).toEqual([['k1', 'k2'], ['k3', 'k4'], ['k5']]);
  });
});
