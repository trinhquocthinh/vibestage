import {
  ERROR_CODE,
  migrateSceneParameters,
  validateSceneParameters,
  type SceneParameterValueMap,
  type TransientSceneDraftDto,
} from '@vibestage/contracts';
import type {
  ScenePresetRecord,
  ScenePresetRepositoryPort,
} from '@api/features/scenes/application/ports/scenePresetRepositoryPort.js';
import type { CreateSceneRecordInput } from '@api/features/scenes/application/ports/sceneRepositoryPort.js';
import { AppError } from '@api/shared/errors/AppError.js';
import {
  evaluateDraftPromotionTier,
  resolvePromotedSceneTitle,
} from '../domain/completeRegistrationPolicy.js';

export interface ValidatedDraftPlan {
  readonly preset: ScenePresetRecord;
  readonly title: string;
  readonly parameters: SceneParameterValueMap;
}

export async function validateTransientDraft(
  draft: TransientSceneDraftDto | undefined,
  presetRepo: ScenePresetRepositoryPort,
): Promise<ValidatedDraftPlan | null> {
  if (!draft) {
    return null;
  }
  const preset = await presetRepo.findPresetById(draft.presetId);
  if (!preset || !preset.licenseVerified || preset.status === 'draft') {
    throw new AppError(ERROR_CODE.ERR_PRESET_NOT_FOUND, 404, 'The selected scene preset could not be found.');
  }
  if (preset.status === 'deprecated') {
    throw new AppError(ERROR_CODE.ERR_PRESET_DEPRECATED, 409, 'This scene preset is deprecated.');
  }
  if (Object.getPrototypeOf(draft.parameters) !== Object.prototype) {
    throw new AppError(
      ERROR_CODE.ERR_INVALID_SCENE_PARAMETER,
      422,
      'One or more scene parameters are out of valid bounds.',
    );
  }
  const parameters = resolvePromotedDraftParameters(preset, draft);
  return {
    preset,
    title: resolvePromotedSceneTitle(draft.title, preset.nameEn),
    parameters,
  };
}

function resolvePromotedDraftParameters(
  preset: ScenePresetRecord,
  draft: TransientSceneDraftDto,
): SceneParameterValueMap {
  if (draft.schemaVersion !== undefined && draft.schemaVersion !== preset.schemaVersion) {
    const migrated = migrateSceneParameters({
      presetId: preset.id,
      fromVersion: draft.schemaVersion,
      targetVersion: preset.schemaVersion,
      targetParameterGroups: preset.parameterGroups,
      parameters: draft.parameters,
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

  const validation = validateSceneParameters(preset.parameterGroups, draft.parameters);
  if (!validation.ok) {
    throw new AppError(
      ERROR_CODE.ERR_INVALID_SCENE_PARAMETER,
      422,
      'One or more scene parameters are out of valid bounds.',
    );
  }
  return validation.value;
}

export function buildPromotedSceneInput(
  validatedDraft: ValidatedDraftPlan | null,
  ownerId: string,
  userPlan: 'free' | 'pro',
  nowIso: string,
  generateSceneId?: () => string,
): { readonly scene: CreateSceneRecordInput | null; readonly warning?: 'ERR_PRO_PLAN_REQUIRED' } {
  if (!validatedDraft) {
    return { scene: null };
  }
  if (evaluateDraftPromotionTier(validatedDraft.preset.tier, userPlan) === 'skip_pro_warning') {
    return { scene: null, warning: ERROR_CODE.ERR_PRO_PLAN_REQUIRED };
  }
  return {
    scene: {
      id: generateSceneId ? generateSceneId() : `scn_${crypto.randomUUID()}`,
      ownerId,
      presetId: validatedDraft.preset.id,
      schemaVersion: validatedDraft.preset.schemaVersion,
      title: validatedDraft.title,
      parameters: validatedDraft.parameters,
      status: 'draft',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  };
}
