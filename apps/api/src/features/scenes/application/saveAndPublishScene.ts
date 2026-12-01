import {
  ERROR_CODE,
  validateSceneParameters,
  type PresetParameterMigrationStep,
  type SceneDto,
  type SceneParameterValueMap,
} from '@vibestage/contracts';
import type { QuotaRepositoryPort } from '@api/features/billing/application/ports/quotaRepositoryPort.js';
import { AppError } from '@api/shared/errors/AppError.js';
import { evaluateSceneSavePolicy } from '../domain/evaluateSceneSavePolicy.js';
import type { MediaStoragePort } from './ports/mediaStoragePort.js';
import type { ScenePresetRecord, ScenePresetRepositoryPort } from './ports/scenePresetRepositoryPort.js';
import type { SceneRecord, SceneRepositoryPort } from './ports/sceneRepositoryPort.js';
import {
  areParameterMapsEqual,
  persistUpdateAndCleanupPoster,
  toSceneDto,
  upgradeExistingSceneParameters,
  uploadPosterObject,
} from './scenePersistenceHelpers.js';

export { toSceneDto } from './scenePersistenceHelpers.js';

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
  readonly presetMigrations?: Readonly<Record<string, readonly PresetParameterMigrationStep[]>> | undefined;
  readonly now?: () => Date;
  readonly generateId?: () => string;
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

async function loadRequiredPreset(
  presetRepository: ScenePresetRepositoryPort,
  presetId: string,
): Promise<ScenePresetRecord> {
  const preset = await presetRepository.findPresetById(presetId);
  if (!preset) {
    throw new AppError(ERROR_CODE.ERR_PRESET_NOT_FOUND, 404, 'The selected scene preset could not be found.');
  }
  return preset;
}

function evaluateSceneDecision(options: {
  readonly mode: 'create' | 'update';
  readonly actor: AuthenticatedSceneActor;
  readonly preset: ScenePresetRecord;
  readonly targetStatus: 'draft' | 'published';
  readonly parametersChanged: boolean;
  readonly hasNewPoster: boolean;
  readonly existingScene?: SceneRecord;
}) {
  return evaluateSceneSavePolicy({
    mode: options.mode,
    actorId: options.actor.userId,
    actorPlan: options.actor.subscriptionPlan,
    presetStatus: options.preset.status,
    presetTier: options.preset.tier,
    presetLicenseVerified: options.preset.licenseVerified,
    targetStatus: options.targetStatus,
    parametersChanged: options.parametersChanged,
    hasNewPoster: options.hasNewPoster,
    hasExistingPoster: options.existingScene?.poster !== null && options.existingScene?.poster !== undefined,
    ...(options.existingScene
      ? { existingScene: { ownerId: options.existingScene.ownerId, status: options.existingScene.status } }
      : {}),
  });
}

async function handleCreateScene(
  input: SaveAndPublishSceneInput,
  deps: SaveAndPublishSceneDeps,
  nowIso: string,
): Promise<SceneDto> {
  if (!input.presetId || !input.title) {
    throw new AppError(ERROR_CODE.ERR_BAD_REQUEST, 400, 'Malformed request payload.');
  }
  const preset = await loadRequiredPreset(deps.presetRepository, input.presetId);
  const parameters = assertValidParameters(preset, input.parameters ?? {});
  const decision = evaluateSceneDecision({
    mode: 'create',
    actor: input.actor,
    preset,
    targetStatus: input.targetStatus ?? 'draft',
    parametersChanged: true,
    hasNewPoster: input.posterBytes !== undefined,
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
  const preset = await loadRequiredPreset(deps.presetRepository, existing.presetId);
  const upgradedBase = upgradeExistingSceneParameters(existing, preset, deps.presetMigrations);
  const nextParameters =
    input.parameters !== undefined
      ? assertValidParameters(preset, input.parameters, upgradedBase)
      : upgradedBase;

  const targetStatus = input.targetStatus ?? (existing.status === 'published' ? 'published' : 'draft');
  const decision = evaluateSceneDecision({
    mode: 'update',
    actor: input.actor,
    preset,
    targetStatus,
    parametersChanged: !areParameterMapsEqual(upgradedBase, nextParameters),
    hasNewPoster: input.posterBytes !== undefined,
    existingScene: existing,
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

// Use case tạo mới, cập nhật tham số và công bố Scene kèm ScenePoster lên R2 (SPEC-006, TR-4, SPEC-020).
export async function saveAndPublishScene(
  input: SaveAndPublishSceneInput,
  deps: SaveAndPublishSceneDeps,
): Promise<SceneDto> {
  const nowIso = (deps.now ? deps.now() : new Date()).toISOString();
  return input.sceneId
    ? handleUpdateScene(input.sceneId, input, deps, nowIso)
    : handleCreateScene(input, deps, nowIso);
}
