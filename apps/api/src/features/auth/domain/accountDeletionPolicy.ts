import { AppError } from '@api/shared/errors/AppError.js';

const DELETE_ACCOUNT_CONFIRMATION_TOKEN = 'DELETE';
const DEFAULT_R2_DELETE_CHUNK_SIZE = 1000;

export interface OwnedR2KeySources {
  readonly stageOgPosterR2Key: string | null;
  readonly scenePosterR2Keys: readonly string[];
  readonly mediaAssetR2Keys: readonly string[];
}

// Kiểm tra chuỗi xác nhận xóa tài khoản khớp tuyệt đối "DELETE" (không trim/lowercase) theo SPEC-014 & TC-040.
export function assertDeleteConfirmation(confirmationText: string): void {
  if (confirmationText !== DELETE_ACCOUNT_CONFIRMATION_TOKEN) {
    throw new AppError(
      'ERR_DELETE_CONFIRMATION_MISMATCH',
      422,
      'Confirmation text must exactly match "DELETE" to permanently remove your account.',
    );
  }
}

// Gom toàn bộ R2 keys thuộc sở hữu user (ogPoster, scenePosters, mediaAssets), loại rỗng và khử trùng lặp.
export function collectUniqueOwnedR2Keys(sources: OwnedR2KeySources): readonly string[] {
  const unique = new Set<string>();
  const addIfNonEmpty = (raw: string | null | undefined) => {
    if (typeof raw !== 'string') return;
    const trimmed = raw.trim();
    if (trimmed.length > 0) unique.add(trimmed);
  };

  addIfNonEmpty(sources.stageOgPosterR2Key);
  for (const key of sources.scenePosterR2Keys) addIfNonEmpty(key);
  for (const key of sources.mediaAssetR2Keys) addIfNonEmpty(key);
  return Array.from(unique);
}

// Chia danh sách R2 key thành các lô tối đa 1000 khóa theo giới hạn R2Bucket.delete().
export function chunkR2Keys(
  keys: readonly string[],
  maxChunkSize = DEFAULT_R2_DELETE_CHUNK_SIZE,
): ReadonlyArray<readonly string[]> {
  const size = Math.max(1, Math.trunc(maxChunkSize));
  const chunks: Array<readonly string[]> = [];
  for (let i = 0; i < keys.length; i += size) {
    chunks.push(keys.slice(i, i + size));
  }
  return chunks;
}
