import {
  ERROR_CODE,
  migrateSceneParameters,
  type PresetParameterMigrationStep,
  type SceneDto,
  type SceneParameterValueMap,
} from '@vibestage/contracts';
import type { QuotaRepositoryPort } from '@api/features/billing/application/ports/quotaRepositoryPort.js';
import { resolvePosterByteLimit } from '@api/features/billing/domain/quotaPolicy.js';
import { AppError } from '@api/shared/errors/AppError.js';
import { inspectPosterImageBytes, MAX_POSTER_BYTES } from '../domain/inspectPosterImageBytes.js';
import type { MediaStoragePort } from './ports/mediaStoragePort.js';
import type { ScenePresetRecord } from './ports/scenePresetRepositoryPort.js';
import type {
  SceneRecord,
  SceneRepositoryPort,
  UpdateSceneRecordInput,
  UpsertScenePosterInput,
} from './ports/sceneRepositoryPort.js';

export interface ScenePersistenceDeps {
  readonly sceneRepository: SceneRepositoryPort;
  readonly mediaStorage: MediaStoragePort;
  readonly quotaRepository?: QuotaRepositoryPort | undefined;
}

// Chuyển đổi bản ghi SceneRecord thành DTO giao tiếp HTTP công khai.
export function toSceneDto(record: SceneRecord): SceneDto {
  const { poster } = record;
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
    poster: poster
      ? {
          url: `/media/${poster.r2Key}`,
          r2Key: poster.r2Key,
          contentHash: poster.contentHash,
          width: poster.width,
          height: poster.height,
          updatedAt: poster.updatedAt,
        }
      : null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export function areParameterMapsEqual(a: SceneParameterValueMap, b: SceneParameterValueMap): boolean {
  const keysA = Object.keys(a);
  return keysA.length === Object.keys(b).length && keysA.every((key) => a[key] === b[key]);
}

async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes).buffer);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function uploadPosterObject(
  sceneId: string,
  posterBytes: Uint8Array,
  actorPlan: 'free' | 'pro',
  nowIso: string,
  deps: Pick<ScenePersistenceDeps, 'mediaStorage' | 'quotaRepository'>,
): Promise<UpsertScenePosterInput> {
  const quotaPolicy = deps.quotaRepository ? await deps.quotaRepository.findByPlan(actorPlan) : null;
  const inspected = inspectPosterImageBytes(
    posterBytes,
    resolvePosterByteLimit(quotaPolicy, MAX_POSTER_BYTES),
  );
  const contentHash = await computeSha256Hex(posterBytes);
  const r2Key = `posters/${sceneId}/${contentHash.slice(0, 16)}.${inspected.extension}`;
  await deps.mediaStorage.putObject({ key: r2Key, bytes: posterBytes, contentType: inspected.mimeType });
  return { r2Key, contentHash, width: inspected.width, height: inspected.height, updatedAt: nowIso };
}

export function upgradeExistingSceneParameters(
  existing: SceneRecord,
  preset: ScenePresetRecord,
  customMigrations?: Readonly<Record<string, readonly PresetParameterMigrationStep[]>>,
): SceneParameterValueMap {
  if (existing.schemaVersion === preset.schemaVersion) {
    return existing.parameters;
  }
  const migrated = migrateSceneParameters({
    presetId: preset.id,
    fromVersion: existing.schemaVersion,
    targetVersion: preset.schemaVersion,
    targetParameterGroups: preset.parameterGroups,
    parameters: { ...existing.parameters },
    customMigrations,
  });
  if (!migrated.ok) {
    throw new AppError(
      migrated.errorCode,
      migrated.errorCode === ERROR_CODE.ERR_SCHEMA_MIGRATION_MISSING ? 500 : 422,
      migrated.message,
    );
  }
  return migrated.parameters;
}

export async function persistUpdateAndCleanupPoster(
  updateInput: UpdateSceneRecordInput,
  previousPosterR2Key: string | null,
  deps: Pick<ScenePersistenceDeps, 'sceneRepository' | 'mediaStorage'>,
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
