import { ERROR_CODE, type AccountDataExportDto } from '@vibestage/contracts';
import { AppError } from '@api/shared/errors/AppError.js';
import type { AccountLifecycleRepositoryPort } from './ports/accountLifecyclePort.js';

interface ExportAccountDataInput {
  readonly userId: string;
}

interface ExportAccountDataDeps {
  readonly accountLifecycleRepository: AccountLifecycleRepositoryPort;
  readonly now?: () => Date;
}

// Use case xuất toàn bộ dữ liệu cá nhân của chủ tài khoản sang JSON sạch không chứa trường bí mật (SPEC-014, BR-043, TC-039).
export async function exportAccountData(
  input: ExportAccountDataInput,
  deps: ExportAccountDataDeps,
): Promise<AccountDataExportDto> {
  const snapshot = await deps.accountLifecycleRepository.loadAccountExportSnapshot(input.userId);
  if (!snapshot) {
    throw new AppError(ERROR_CODE.ERR_UNAUTHORIZED, 401, 'Authenticated account no longer exists.');
  }

  return {
    exportedAt: (deps.now ? deps.now() : new Date()).toISOString(),
    ...snapshot,
  };
}
