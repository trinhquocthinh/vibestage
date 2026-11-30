import {
  ERROR_CODE,
  type CommitSocialExportBodyDto,
  type CommitSocialExportResponseDto,
} from '@vibestage/contracts';
import type { OptionalActor } from '@api/shared/auth/resolveOptionalActor.js';
import { AppError } from '@api/shared/errors/AppError.js';
import { sha256Hex, verifySignedToken } from '@api/shared/utils/crypto/hmacSign.js';
import { formatSocialExportActorKey } from '../domain/computeGuestQuotaKey.js';
import { extractVerifiedGuestActorKey } from '../domain/resolveGuestActorKeys.js';
import {
  EXPORT_TOKEN_DOMAIN_TAG,
  parseExportTokenPayload,
  type SocialExportTokenPayload,
} from './exportTokenPayload.js';
import type { SocialExportQuotaRepositoryPort } from './ports/socialExportQuotaRepositoryPort.js';

export interface CommitSocialExportInput {
  readonly actor: OptionalActor;
  readonly cookieHeader?: string | undefined;
  readonly quotaSecret: string;
  readonly body: CommitSocialExportBodyDto;
}

export interface CommitSocialExportDeps {
  readonly quotaRepository: SocialExportQuotaRepositoryPort;
  readonly now?: () => Date;
}

async function assertTokenOwnership(
  input: CommitSocialExportInput,
  payload: SocialExportTokenPayload,
): Promise<void> {
  if (payload.actorKey.startsWith('u:')) {
    if (input.actor.kind !== 'member') {
      throw new AppError(
        ERROR_CODE.ERR_UNAUTHORIZED,
        401,
        'Authentication is required to commit this export token.',
      );
    }
    const callerKey = formatSocialExportActorKey({ kind: 'member', userId: input.actor.userId });
    if (payload.actorKey !== callerKey) {
      throw new AppError(
        ERROR_CODE.ERR_FORBIDDEN_NOT_OWNER,
        403,
        'You do not have permission to commit this export token.',
      );
    }
    return;
  }

  if (payload.actorKey.startsWith('g:')) {
    const cookieActorKey = await extractVerifiedGuestActorKey(input.cookieHeader, input.quotaSecret);
    if (cookieActorKey && cookieActorKey !== payload.actorKey) {
      throw new AppError(
        ERROR_CODE.ERR_FORBIDDEN_NOT_OWNER,
        403,
        'You do not have permission to commit this export token.',
      );
    }
    return;
  }

  throw new AppError(ERROR_CODE.ERR_BAD_REQUEST, 400, 'Invalid or expired export token.');
}

function computeRemainingDailyQuota(
  payload: SocialExportTokenPayload,
  quotaPolicy: { readonly maxDailySocialExports: number; readonly maxDailyExportsPerNetwork: number },
  result: { readonly exportCount: number; readonly networkExportCount?: number },
): number {
  const actorRemaining = Math.max(0, quotaPolicy.maxDailySocialExports - result.exportCount);
  if (payload.networkKey && result.networkExportCount !== undefined) {
    return Math.min(
      actorRemaining,
      Math.max(0, quotaPolicy.maxDailyExportsPerNetwork - result.networkExportCount),
    );
  }
  return actorRemaining;
}

// Use case xác minh exportToken HMAC và chốt trừ đúng 1 lượt nguyên tử (idempotent theo last_export_token_hash).
export async function commitSocialExport(
  input: CommitSocialExportInput,
  deps: CommitSocialExportDeps,
): Promise<CommitSocialExportResponseDto> {
  const now = deps.now ? deps.now() : new Date();
  const verifiedJson = await verifySignedToken(
    input.quotaSecret,
    EXPORT_TOKEN_DOMAIN_TAG,
    input.body.exportToken,
  );
  const payload = verifiedJson ? parseExportTokenPayload(verifiedJson) : null;
  if (!payload || now.getTime() > payload.exp) {
    throw new AppError(ERROR_CODE.ERR_BAD_REQUEST, 400, 'Invalid or expired export token.');
  }

  await assertTokenOwnership(input, payload);

  const quotaPolicy = await deps.quotaRepository.findQuotaPolicyByPlan(payload.plan);
  if (!quotaPolicy) {
    throw new AppError(ERROR_CODE.ERR_INTERNAL, 500, 'Quota policy configuration is missing.');
  }

  const tokenHash = await sha256Hex(input.body.exportToken);
  const result = await deps.quotaRepository.commitDailyExportAtomically({
    actorKey: payload.actorKey,
    utcDate: payload.utcDate,
    tokenHash,
    maxDailySocialExports: quotaPolicy.maxDailySocialExports,
    updatedAt: now.toISOString(),
    networkKey: payload.networkKey,
    maxDailyExportsPerNetwork: payload.networkKey ? quotaPolicy.maxDailyExportsPerNetwork : undefined,
  });

  if (result.status === 'quota_exceeded') {
    throw new AppError(
      ERROR_CODE.ERR_DAILY_QUOTA_EXCEEDED,
      429,
      'Daily social export quota has been reached. Quota resets at 00:00 UTC.',
    );
  }

  return {
    committed: true,
    idempotentReplay: result.status === 'idempotent_replay',
    remainingDailyQuota: computeRemainingDailyQuota(payload, quotaPolicy, result),
  };
}
