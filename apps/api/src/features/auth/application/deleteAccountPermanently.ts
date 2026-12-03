import { ERROR_CODE, type DeleteAccountResponseDto } from '@vibestage/contracts';
import { AppError } from '@api/shared/errors/AppError.js';
import {
  assertDeleteConfirmation,
  chunkR2Keys,
  collectUniqueOwnedR2Keys,
} from '../domain/accountDeletionPolicy.js';
import type {
  AccountLifecycleRepositoryPort,
  AccountMediaCleanupPort,
} from './ports/accountLifecyclePort.js';

interface DeleteAccountPermanentlyInput {
  readonly userId: string;
  readonly confirmationText: string;
}

interface DeleteAccountPermanentlyDeps {
  readonly accountLifecycleRepository: AccountLifecycleRepositoryPort;
  readonly mediaCleanup: AccountMediaCleanupPort;
}

// Use case xóa cứng tài khoản: xóa R2 TRƯỚC (idempotent, không nuốt lỗi) rồi xóa cứng D1 nguyên tử, bảo toàn Remix người khác (SPEC-014, BR-044, TC-040).
export async function deleteAccountPermanently(
  input: DeleteAccountPermanentlyInput,
  deps: DeleteAccountPermanentlyDeps,
): Promise<DeleteAccountResponseDto> {
  assertDeleteConfirmation(input.confirmationText);

  const r2Sources = await deps.accountLifecycleRepository.listOwnedR2KeySources(input.userId);
  if (!r2Sources) {
    throw new AppError(ERROR_CODE.ERR_UNAUTHORIZED, 401, 'Authenticated account no longer exists.');
  }

  for (const chunk of chunkR2Keys(collectUniqueOwnedR2Keys(r2Sources))) {
    await deps.mediaCleanup.deleteObjects(chunk);
  }

  const deleted = await deps.accountLifecycleRepository.hardDeleteAccountAtomically(
    input.userId,
    `u:${input.userId}`,
  );
  if (!deleted) {
    throw new AppError(ERROR_CODE.ERR_UNAUTHORIZED, 401, 'Authenticated account no longer exists.');
  }

  return { deleted: true };
}
