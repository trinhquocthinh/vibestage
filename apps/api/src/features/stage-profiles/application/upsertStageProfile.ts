import {
  ERROR_CODE,
  STAGE_BLOCK_STATUS,
  validateSafeUrl,
  validateStageHandle,
  type StageBlockInput,
  type StageProfileDto,
} from '@vibestage/contracts';
import type { QuotaRepositoryPort } from '@api/features/billing/application/ports/quotaRepositoryPort.js';
import { resolvePosterByteLimit } from '@api/features/billing/domain/quotaPolicy.js';
import type { MediaStoragePort } from '@api/features/scenes/application/ports/mediaStoragePort.js';
import {
  inspectPosterImageBytes,
  MAX_POSTER_BYTES,
} from '@api/features/scenes/domain/inspectPosterImageBytes.js';
import type { AuthenticatedActor } from '@api/shared/auth/resolveAuthenticatedActor.js';
import { AppError } from '@api/shared/errors/AppError.js';
import {
  evaluateStageProfilePolicy,
  type StageBlockPolicyInput,
} from '../domain/evaluateStageProfilePolicy.js';
import { toStageProfileDto } from './getMyStageProfile.js';
import type { StageProfileRecord, StageProfileRepositoryPort } from './ports/stageProfileRepositoryPort.js';

export interface UpsertStageProfileInput {
  readonly actor: AuthenticatedActor;
  readonly handle: string;
  readonly displayName: string;
  readonly bio?: string | null | undefined;
  readonly hideFooterBadge?: boolean | undefined;
  readonly targetStatus: 'draft' | 'published';
  readonly blocks: readonly StageBlockInput[];
  readonly ogPosterBytes?: Uint8Array | undefined;
}

export interface UpsertStageProfileDeps {
  readonly stageProfileRepository: StageProfileRepositoryPort;
  readonly quotaRepository: QuotaRepositoryPort;
  readonly mediaStorage: MediaStoragePort;
  readonly now?: () => Date;
  readonly generateId?: () => string;
}

function handleTakenError(): AppError {
  return new AppError(
    ERROR_CODE.ERR_HANDLE_RESERVED_OR_TAKEN,
    409,
    'This profile handle is already taken or reserved.',
  );
}

function extractErrorMessageChain(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const cause = 'cause' in error ? (error as { cause?: unknown }).cause : undefined;
  return cause ? `${error.message} ${extractErrorMessageChain(cause)}` : error.message;
}

const ASCII_HANDLE_CHARS_PATTERN = /^[A-Za-z0-9-]+$/;

function isUniqueConstraintForColumn(error: unknown, column: string): boolean {
  const message = extractErrorMessageChain(error);
  return /unique/i.test(message) && message.toLowerCase().includes(column.toLowerCase());
}

async function computeSha256Prefix(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes).buffer);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 16);
}

async function validateAndResolveHandle(
  rawHandle: string,
  actorUserId: string,
  repo: StageProfileRepositoryPort,
): Promise<string> {
  const trimmed = rawHandle.trim();
  if (ASCII_HANDLE_CHARS_PATTERN.test(trimmed) && (await repo.isHandleRevoked(trimmed.toLowerCase()))) {
    throw new AppError(
      ERROR_CODE.ERR_HANDLE_REVOKED,
      409,
      'This handle was revoked after a verified complaint. Please choose another.',
    );
  }
  const handleCheck = validateStageHandle(rawHandle);
  if (!handleCheck.ok) throw handleTakenError();
  const existingOwner = await repo.findByHandle(handleCheck.handle);
  if (existingOwner && existingOwner.ownerId !== actorUserId) throw handleTakenError();
  return handleCheck.handle;
}

function sanitizeStageBlocks(blocks: readonly StageBlockInput[]): StageBlockPolicyInput[] {
  return blocks.map((block) => {
    const urlCheck = validateSafeUrl(block.targetUrl);
    if (!urlCheck.ok) {
      throw new AppError(
        ERROR_CODE.ERR_UNSAFE_TARGET_URL,
        422,
        'Only safe HTTPS or mailto links are allowed.',
      );
    }
    return {
      sceneId: block.sceneId,
      gridSpan: block.gridSpan,
      orderIndex: block.orderIndex,
      targetUrl: urlCheck.url,
    };
  });
}

async function uploadOptionalOgPoster(
  profileId: string,
  ogPosterBytes: Uint8Array | undefined,
  maxBytes: number,
  mediaStorage: MediaStoragePort,
): Promise<string | null> {
  if (!ogPosterBytes || ogPosterBytes.byteLength === 0) return null;
  const inspected = inspectPosterImageBytes(ogPosterBytes, maxBytes);
  const hashPrefix = await computeSha256Prefix(ogPosterBytes);
  const key = `og-posters/${profileId}/${hashPrefix}.${inspected.extension}`;
  await mediaStorage.putObject({ key, bytes: ogPosterBytes, contentType: inspected.mimeType });
  return key;
}

function normalizeBio(bio: string | null | undefined): string | null {
  if (bio === undefined || bio === null) return null;
  const trimmed = bio.trim();
  return trimmed.length > 0 ? trimmed : null;
}

async function persistProfileAndManageOgPoster(
  writeInput: Parameters<StageProfileRepositoryPort['upsertProfileWithBlocks']>[0],
  uploadedR2Key: string | null,
  previousOgPosterR2Key: string | null,
  deps: Pick<UpsertStageProfileDeps, 'stageProfileRepository' | 'mediaStorage'>,
): Promise<StageProfileRecord> {
  let saved: StageProfileRecord;
  try {
    saved = await deps.stageProfileRepository.upsertProfileWithBlocks(writeInput);
  } catch (error) {
    if (uploadedR2Key && uploadedR2Key !== previousOgPosterR2Key) {
      await deps.mediaStorage.deleteObject(uploadedR2Key).catch(() => undefined);
    }
    if (isUniqueConstraintForColumn(error, 'stage_profiles.handle')) {
      throw handleTakenError();
    }
    if (isUniqueConstraintForColumn(error, 'stage_profiles.owner_id')) {
      throw new AppError(
        ERROR_CODE.ERR_BAD_REQUEST,
        409,
        'Stage profile was concurrently created. Please retry.',
      );
    }
    throw error;
  }

  if (uploadedR2Key && previousOgPosterR2Key && previousOgPosterR2Key !== uploadedR2Key) {
    await deps.mediaStorage.deleteObject(previousOgPosterR2Key).catch(() => undefined);
  }
  return saved;
}

async function loadProfileValidationContext(
  input: UpsertStageProfileInput,
  sanitizedBlocks: readonly StageBlockPolicyInput[],
  deps: Pick<UpsertStageProfileDeps, 'stageProfileRepository' | 'quotaRepository'>,
) {
  const uniqueSceneIds = Array.from(new Set(sanitizedBlocks.map((block) => block.sceneId)));
  const [existingProfile, quotaPolicy, foundScenes] = await Promise.all([
    deps.stageProfileRepository.findByOwnerId(input.actor.userId),
    deps.quotaRepository.findByPlan(input.actor.subscriptionPlan),
    uniqueSceneIds.length > 0
      ? deps.stageProfileRepository.findScenesByIds(uniqueSceneIds)
      : Promise.resolve([]),
  ]);
  if (!quotaPolicy) {
    throw new AppError(ERROR_CODE.ERR_INTERNAL, 500, 'Quota policy is missing for the subscription plan.');
  }
  const decision = evaluateStageProfilePolicy({
    actorUserId: input.actor.userId,
    subscriptionPlan: input.actor.subscriptionPlan,
    targetStatus: input.targetStatus,
    hideFooterBadge: Boolean(input.hideFooterBadge),
    maxActiveStageBlocks: quotaPolicy.maxActiveStageBlocks,
    existingProfile,
    hasOgPoster:
      Boolean(input.ogPosterBytes && input.ogPosterBytes.byteLength > 0) ||
      Boolean(existingProfile?.ogPosterR2Key),
    blocks: sanitizedBlocks,
    scenesById: new Map(foundScenes.map((scene) => [scene.id, scene])),
  });
  return { existingProfile, quotaPolicy, decision };
}

// Use case khởi tạo, cập nhật và công bố StageProfile kèm StageBlock & ảnh OG tùy chọn (SPEC-007).
export async function upsertStageProfile(
  input: UpsertStageProfileInput,
  deps: UpsertStageProfileDeps,
): Promise<StageProfileDto> {
  const normalizedHandle = await validateAndResolveHandle(
    input.handle,
    input.actor.userId,
    deps.stageProfileRepository,
  );
  const sanitizedBlocks = sanitizeStageBlocks(input.blocks);
  const { existingProfile, quotaPolicy, decision } = await loadProfileValidationContext(
    input,
    sanitizedBlocks,
    deps,
  );

  const nowIso = (deps.now ? deps.now() : new Date()).toISOString();
  const profileId =
    existingProfile?.id ?? (deps.generateId ? deps.generateId() : `prf_${crypto.randomUUID()}`);
  const previousOgPosterR2Key = existingProfile?.ogPosterR2Key ?? null;
  const uploadedR2Key = await uploadOptionalOgPoster(
    profileId,
    input.ogPosterBytes,
    resolvePosterByteLimit(quotaPolicy, MAX_POSTER_BYTES),
    deps.mediaStorage,
  );

  const saved = await persistProfileAndManageOgPoster(
    {
      id: profileId,
      ownerId: input.actor.userId,
      handle: normalizedHandle,
      displayName: input.displayName.trim(),
      bio: normalizeBio(input.bio),
      hideFooterBadge: decision.effectiveHideFooterBadge,
      ogPosterR2Key: uploadedR2Key ?? previousOgPosterR2Key,
      status: decision.nextStatus,
      createdAt: existingProfile?.createdAt ?? nowIso,
      updatedAt: nowIso,
      blocks: decision.normalizedBlocks.map((block, index) => ({
        id: `blk_${crypto.randomUUID()}`,
        sceneId: block.sceneId,
        gridSpan: block.gridSpan,
        orderIndex: index,
        targetUrl: block.targetUrl,
        status: STAGE_BLOCK_STATUS.PUBLISHED,
        createdAt: nowIso,
      })),
    },
    uploadedR2Key,
    previousOgPosterR2Key,
    deps,
  );
  return toStageProfileDto(saved);
}
