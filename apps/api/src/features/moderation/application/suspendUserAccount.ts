import { ERROR_CODE, type AdminReasonBodyDto, type SuspendAccountResponseDto } from '@vibestage/contracts';
import { AppError } from '@api/shared/errors/AppError.js';
import { sha256Hex } from '@api/shared/utils/crypto/hmacSign.js';
import type { AdminOpsRepositoryPort } from './ports/adminOpsRepositoryPort.js';

interface SuspendUserAccountInput {
  readonly userId: string;
  readonly adminEmail: string;
  readonly body: AdminReasonBodyDto;
}

interface SuspendUserAccountDeps {
  readonly adminOpsRepository: AdminOpsRepositoryPort;
  readonly now?: () => Date;
  readonly generateAuditLogId?: () => string;
}

// Use case khóa vĩnh viễn tài khoản, hủy toàn bộ phiên, ẩn nội dung công khai và chặn định danh OAuth (TC-069, BR-052).
export async function suspendUserAccount(
  input: SuspendUserAccountInput,
  deps: SuspendUserAccountDeps,
): Promise<SuspendAccountResponseDto> {
  const user = await deps.adminOpsRepository.findUserWithIdentities(input.userId);
  if (!user) {
    throw new AppError(ERROR_CODE.ERR_NOT_FOUND, 404, 'User account was not found.');
  }

  // Băm đúng sha256Hex(providerSubject.trim()) để khớp hoàn toàn với bộ kiểm tra blocked_identities ở luồng OAuth.
  const blockedIdentities = await Promise.all(
    user.identities.map(async (identity) => ({
      provider: identity.provider,
      providerSubjectHash: await sha256Hex(identity.providerSubject.trim()),
    })),
  );

  const nowIso = (deps.now ? deps.now() : new Date()).toISOString();
  const auditLogId = deps.generateAuditLogId
    ? deps.generateAuditLogId()
    : `aud_${crypto.randomUUID().replace(/-/gu, '')}`;

  await deps.adminOpsRepository.suspendUserAccountAtomically({
    userId: user.id,
    reason: input.body.reason.trim(),
    adminEmail: input.adminEmail,
    auditLogId,
    nowIso,
    blockedIdentities,
  });

  return {
    suspended: true,
    userId: user.id,
    blockedIdentityCount: blockedIdentities.length,
  };
}
