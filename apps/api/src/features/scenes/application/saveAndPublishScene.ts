import {
  ERROR_CODE,
  validateSceneParameters,
  type SceneDto,
  type SceneParameterValueMap,
} from '@vibestage/contracts';
import type { QuotaRepositoryPort } from '@api/features/billing/application/ports/quotaRepositoryPort.js';
import { resolvePosterByteLimit } from '@api/features/billing/domain/quotaPolicy.js';
import { AppError } from '@api/shared/errors/AppError.js';
import { evaluateSceneSavePolicy } from '../domain/evaluateSceneSavePolicy.js';
import { inspectPosterImageBytes, MAX_POSTER_BYTES } from '../domain/inspectPosterImageBytes.js';
import type { MediaStoragePort } from './ports/mediaStoragePort.js';
import type { ScenePresetRecord, ScenePresetRepositoryPort } from './ports/scenePresetRepositoryPort.js';
import type {
  SceneRecord,
  SceneRepositoryPort,
  UpdateSceneRecordInput,
  UpsertScenePosterInput,
} from './ports/sceneRepositoryPort.js';

interface AuthenticatedSceneActor {
  readonly userId: string;
  readonly subscriptionPlan: 'free' | 'pro';
}

export interface SaveAndPublishSceneInput {
  readonly actor: AuthenticatedSceneActor;
  readonly sceneId?: string | undefined;
  readonly presetId?: string | undefined;
  readonly title?: string | undefined;
  readonly parameters?: Record<string, unknown> | undefined;
  readonly targetStatus?: 'draft' | 'published' | undefined;
  readonly posterBytes?: Uint8Array | undefined;
}

export interface SaveAndPublishSceneDeps {
  readonly presetRepository: ScenePresetRepositoryPort;
  readonly sceneRepository: SceneRepositoryPort;
  readonly mediaStorage: MediaStoragePort;
  readonly quotaRepository?: QuotaRepositoryPort | undefined;
  readonly now?: () => Date;
  readonly generateId?: () => string;
}

export function toSceneDto(record: SceneRecord): SceneDto {
  return {
    id: record.id,
    ownerId: record.ownerId,
    presetId: record.presetId,
    schemaVersion: record.schemaVersion,
    title: record.title,
    parameters: record.parameters,
    cornerSignatureMode: record.cornerSignatureMode,
    customSignatureHandle: record.customSignatureHandle,
    allowRemix: record.allowRemix,
    status: record.status,
    remixCount: record.remixCount,
    poster: record.poster
      ? {
          url: `/media/${record.poster.r2Key}`,
          r2Key: record.poster.r2Key,
          contentHash: record.poster.contentHash,
          width: record.poster.width,
          height: record.poster.height,
          updatedAt: record.poster.updatedAt,
        }
      : null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

function areParameterMapsEqual(a: SceneParameterValueMap, b: SceneParameterValueMap): boolean {
  const keysA = Object.keys(a);
  return keysA.length === Object.keys(b).length && keysA.every((key) => a[key] === b[key]);
}

async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function uploadPosterObject(
  sceneId: string,
  posterBytes: Uint8Array,
  actorPlan: 'free' | 'pro',
  nowIso: string,
  deps: SaveAndPublishSceneDeps,
): Promise<UpsertScenePosterInput> {
  const quotaPolicy = deps.quotaRepository ? await deps.quotaRepository.findByPlan(actorPlan) : null;
  const maxPosterBytes = resolvePosterByteLimit(quotaPolicy, MAX_POSTER_BYTES);
  const inspected = inspectPosterImageBytes(posterBytes, maxPosterBytes);
  const contentHash = await computeSha256Hex(posterBytes);
  const r2Key = `posters/${sceneId}/${contentHash.slice(0, 16)}.${inspected.extension}`;
  await deps.mediaStorage.putObject({ key: r2Key, bytes: posterBytes, contentType: inspected.mimeType });
  return { r2Key, contentHash, width: inspected.width, height: inspected.height, updatedAt: nowIso };
}

function assertValidParameters(
  preset: ScenePresetRecord,
  candidate: Record<string, unknown>,
  previous?: SceneParameterValueMap,
): SceneParameterValueMap {
  const validation = validateSceneParameters(preset.parameterGroups, candidate, previous);
  if (!validation.ok) {
    throw new AppError(
      ERROR_CODE.ERR_INVALID_SCENE_PARAMETER,
      422,
      'One or more scene parameters are out of valid bounds.',
    );
  }
  return validation.value;
}

async function persistUpdateAndCleanupPoster(
  updateInput: UpdateSceneRecordInput,
  previousPosterR2Key: string | null,
  deps: SaveAndPublishSceneDeps,
): Promise<SceneRecord> {
  let updated: SceneRecord;
  try {
    updated = await deps.sceneRepository.updateSceneWithPoster(updateInput);
  } catch (error) {
    if (updateInput.poster && updateInput.poster.r2Key !== previousPosterR2Key) {
      await deps.mediaStorage.deleteObject(updateInput.poster.r2Key).catch(() => undefined);
    }
    throw error;
  }

  // Dọn ảnh poster R2 cũ sau khi D1 đã ghi thành công key mới (TR-4).
  if (updateInput.poster && previousPosterR2Key && previousPosterR2Key !== updateInput.poster.r2Key) {
    await deps.mediaStorage.deleteObject(previousPosterR2Key);
  }
  return updated;
}

async function handleCreateScene(
  input: SaveAndPublishSceneInput,
  deps: SaveAndPublishSceneDeps,
  nowIso: string,
): Promise<SceneDto> {
  if (!input.presetId || !input.title) {
    throw new AppError(ERROR_CODE.ERR_BAD_REQUEST, 400, 'Malformed request payload.');
  }
  const preset = await deps.presetRepository.findPresetById(input.presetId);
  if (!preset) {
    throw new AppError(ERROR_CODE.ERR_PRESET_NOT_FOUND, 404, 'The selected scene preset could not be found.');
  }

  const parameters = assertValidParameters(preset, input.parameters ?? {});
  const decision = evaluateSceneSavePolicy({
    mode: 'create',
    actorId: input.actor.userId,
    actorPlan: input.actor.subscriptionPlan,
    presetStatus: preset.status,
    presetTier: preset.tier,
    presetLicenseVerified: preset.licenseVerified,
    targetStatus: input.targetStatus ?? 'draft',
    parametersChanged: true,
    hasNewPoster: input.posterBytes !== undefined,
    hasExistingPoster: false,
  });

  const sceneId = deps.generateId ? deps.generateId() : `scn_${crypto.randomUUID()}`;
  const created = await deps.sceneRepository.createScene({
    id: sceneId,
    ownerId: input.actor.userId,
    presetId: preset.id,
    schemaVersion: preset.schemaVersion,
    title: input.title,
    parameters,
    status: decision.nextStatus,
    createdAt: nowIso,
    updatedAt: nowIso,
  });
  return toSceneDto(created);
}

async function handleUpdateScene(
  sceneId: string,
  input: SaveAndPublishSceneInput,
  deps: SaveAndPublishSceneDeps,
  nowIso: string,
): Promise<SceneDto> {
  const existing = await deps.sceneRepository.findSceneById(sceneId);
  if (!existing) {
    throw new AppError(ERROR_CODE.ERR_SCENE_NOT_FOUND, 404, 'The requested scene does not exist.');
  }
  const preset = await deps.presetRepository.findPresetById(existing.presetId);
  if (!preset) {
    throw new AppError(ERROR_CODE.ERR_PRESET_NOT_FOUND, 404, 'The selected scene preset could not be found.');
  }

  const nextParameters =
    input.parameters !== undefined
      ? assertValidParameters(preset, input.parameters, existing.parameters)
      : existing.parameters;

  const targetStatus = input.targetStatus ?? (existing.status === 'published' ? 'published' : 'draft');
  const decision = evaluateSceneSavePolicy({
    mode: 'update',
    actorId: input.actor.userId,
    actorPlan: input.actor.subscriptionPlan,
    presetStatus: preset.status,
    presetTier: preset.tier,
    presetLicenseVerified: preset.licenseVerified,
    targetStatus,
    parametersChanged: !areParameterMapsEqual(existing.parameters, nextParameters),
    hasNewPoster: input.posterBytes !== undefined,
    hasExistingPoster: existing.poster !== null,
    existingScene: { ownerId: existing.ownerId, status: existing.status },
  });

  const uploadedPoster = input.posterBytes
    ? await uploadPosterObject(existing.id, input.posterBytes, input.actor.subscriptionPlan, nowIso, deps)
    : undefined;

  const updated = await persistUpdateAndCleanupPoster(
    {
      id: existing.id,
      ownerId: input.actor.userId,
      schemaVersion: preset.schemaVersion,
      title: input.title ?? existing.title,
      parameters: nextParameters,
      status: decision.nextStatus,
      updatedAt: nowIso,
      ...(uploadedPoster ? { poster: uploadedPoster } : {}),
    },
    existing.poster?.r2Key ?? null,
    deps,
  );
  return toSceneDto(updated);
}

// Use case tạo mới, cập nhật tham số và công bố Scene kèm ScenePoster lên R2 (SPEC-006, TR-4).
export async function saveAndPublishScene(
  input: SaveAndPublishSceneInput,
  deps: SaveAndPublishSceneDeps,
): Promise<SceneDto> {
  const nowIso = (deps.now ? deps.now() : new Date()).toISOString();
  return input.sceneId
    ? handleUpdateScene(input.sceneId, input, deps, nowIso)
    : handleCreateScene(input, deps, nowIso);
}
