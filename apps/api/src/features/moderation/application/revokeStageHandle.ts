import { ERROR_CODE, type AdminReasonBodyDto, type RevokeHandleResponseDto } from '@vibestage/contracts';
import { AppError } from '@api/shared/errors/AppError.js';
import { buildRevokedTemporaryHandle, isAlreadyRevokedHandle } from '../domain/adminOpsPolicy.js';
import type { AdminOpsRepositoryPort } from './ports/adminOpsRepositoryPort.js';

const MAX_HANDLE_COLLISION_RETRIES = 8;

interface RevokeStageHandleInput {
  readonly profileId: string;
  readonly adminEmail: string;
  readonly body: AdminReasonBodyDto;
}

interface RevokeStageHandleDeps {
  readonly adminOpsRepository: AdminOpsRepositoryPort;
  readonly now?: () => Date;
  readonly generateAuditLogId?: () => string;
}

async function allocateUniqueRevokedHandle(profileId: string, repo: AdminOpsRepositoryPort): Promise<string> {
  const baseCandidate = buildRevokedTemporaryHandle(profileId);
  if (!(await repo.isStageHandleTaken(baseCandidate))) {
    return baseCandidate;
  }
  for (let attempt = 1; attempt <= MAX_HANDLE_COLLISION_RETRIES; attempt += 1) {
    const candidate = buildRevokedTemporaryHandle(profileId, String(attempt));
    if (!(await repo.isStageHandleTaken(candidate))) {
      return candidate;
    }
  }
  return buildRevokedTemporaryHandle(profileId, crypto.randomUUID().replace(/-/gu, '').slice(0, 6));
}

// Use case thu hồi handle vi phạm thương hiệu, giữ nguyên blocks/scenes và ghi revoked_handles + audit log (TC-072, BR-053).
export async function revokeStageHandle(
  input: RevokeStageHandleInput,
  deps: RevokeStageHandleDeps,
): Promise<RevokeHandleResponseDto> {
  const profile = await deps.adminOpsRepository.findStageProfileForRevoke(input.profileId);
  if (!profile) {
    throw new AppError(ERROR_CODE.ERR_NOT_FOUND, 404, 'Stage profile was not found.');
  }
  if (isAlreadyRevokedHandle(profile.handle)) {
    throw new AppError(ERROR_CODE.ERR_BAD_REQUEST, 400, 'This stage handle has already been revoked.');
  }

  const temporaryHandle = await allocateUniqueRevokedHandle(profile.id, deps.adminOpsRepository);
  const nowIso = (deps.now ? deps.now() : new Date()).toISOString();
  const auditLogId = deps.generateAuditLogId
    ? deps.generateAuditLogId()
    : `aud_${crypto.randomUUID().replace(/-/gu, '')}`;

  const result = await deps.adminOpsRepository.revokeStageHandleAtomically({
    profileId: profile.id,
    originalHandle: profile.handle,
    temporaryHandle,
    reason: input.body.reason.trim(),
    adminEmail: input.adminEmail,
    auditLogId,
    nowIso,
  });
  if (!result.applied) {
    throw new AppError(
      ERROR_CODE.ERR_BAD_REQUEST,
      400,
      'Stage handle was already changed or revoked concurrently.',
    );
  }

  return {
    revoked: true,
    profileId: profile.id,
    revokedHandle: profile.handle,
    temporaryHandle: result.temporaryHandle,
  };
}
