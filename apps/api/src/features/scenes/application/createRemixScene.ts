import {
  ERROR_CODE,
  SCENE_STATUS,
  type PresetParameterMigrationStep,
  type RemixPublicSceneResponse,
  type RemixedSceneDraftDto,
} from '@vibestage/contracts';
import type { AuthenticatedActor } from '@api/shared/auth/resolveAuthenticatedActor.js';
import { AppError } from '@api/shared/errors/AppError.js';
import { evaluateRemixEligibility, sanitizeParametersForRemix } from '../domain/remixPrivacySanitizer.js';
import type { RemixSourceRecord, SceneRemixRepositoryPort } from './ports/sceneRemixRepositoryPort.js';
import { upgradeExistingSceneParameters } from './scenePersistenceHelpers.js';

const MAX_SCENE_ID_LENGTH = 128;

export interface CreateRemixSceneDeps {
  readonly remixRepository: SceneRemixRepositoryPort;
  readonly presetMigrations?: Readonly<Record<string, readonly PresetParameterMigrationStep[]>> | undefined;
  readonly now?: (() => Date) | undefined;
}

export interface CreateRemixSceneResult {
  readonly httpStatus: 200 | 201;
  readonly body: RemixPublicSceneResponse;
}

function assertRemixEligible(
  source: RemixSourceRecord | null,
  actorPlan: 'free' | 'pro',
): { readonly source: RemixSourceRecord; readonly requiresProToSave: boolean } {
  if (!source) {
    throw new AppError(ERROR_CODE.ERR_SCENE_NOT_FOUND, 404, 'The requested scene does not exist.');
  }
  const { requiresProToSave } = evaluateRemixEligibility({
    sceneStatus: source.scene.status,
    allowRemix: source.scene.allowRemix,
    sourceOwnerPlan: source.sourceOwnerPlan,
    sourceOwnerAccountStatus: source.sourceOwnerAccountStatus,
    presetStatus: source.preset.status,
    presetTier: source.preset.tier,
    presetLicenseVerified: source.preset.licenseVerified,
    actorPlan,
  });
  return { source, requiresProToSave };
}

function buildCleanDraft(
  source: RemixSourceRecord,
  presetMigrations?: Readonly<Record<string, readonly PresetParameterMigrationStep[]>>,
): Omit<RemixedSceneDraftDto, 'id'> {
  const upgradedParameters =
    source.scene.schemaVersion !== source.preset.schemaVersion
      ? upgradeExistingSceneParameters(source.scene, source.preset, presetMigrations)
      : source.scene.parameters;

  const sanitizedParameters = sanitizeParametersForRemix(upgradedParameters, source.preset.parameterGroups);
  // Tuyệt đối không sao chép source.scene.title để tránh rò thông tin tác giả gốc (BR-034).
  const cleanTitle = source.preset.nameEn.trim().slice(0, 100) || 'Remixed Scene';

  return {
    presetId: source.preset.id,
    presetSlug: source.preset.slug,
    presetTier: source.preset.tier,
    schemaVersion: source.preset.schemaVersion,
    title: cleanTitle,
    parameters: sanitizedParameters,
    status: SCENE_STATUS.DRAFT,
  };
}

// Use case nhân bản một Scene công khai: kiểm quyền, nâng schemaVersion, lọc riêng tư và ghi D1 nguyên tử (SPEC-009).
export async function createRemixScene(
  actor: AuthenticatedActor,
  sceneId: string,
  deps: CreateRemixSceneDeps,
): Promise<CreateRemixSceneResult> {
  const trimmedId = sceneId.trim();
  if (trimmedId.length === 0 || trimmedId.length > MAX_SCENE_ID_LENGTH) {
    throw new AppError(ERROR_CODE.ERR_SCENE_NOT_FOUND, 404, 'The requested scene does not exist.');
  }

  const loaded = await deps.remixRepository.findRemixSourceBySceneId(trimmedId);
  const { source, requiresProToSave } = assertRemixEligible(loaded, actor.subscriptionPlan);
  const baseDraft = buildCleanDraft(source, deps.presetMigrations);

  if (requiresProToSave) {
    return {
      httpStatus: 200,
      body: { remixedSceneDraft: { id: null, ...baseDraft }, requiresProToSave: true },
    };
  }

  const newSceneId = `scn_${crypto.randomUUID().replace(/-/g, '')}`;
  const remixRecordId = `rmx_${crypto.randomUUID().replace(/-/g, '')}`;
  const createdAt = (deps.now?.() ?? new Date()).toISOString();

  const persisted = await deps.remixRepository.persistRemixScene({
    newSceneId,
    remixRecordId,
    sourceSceneId: source.scene.id,
    ownerId: actor.userId,
    presetId: baseDraft.presetId,
    schemaVersion: baseDraft.schemaVersion,
    title: baseDraft.title,
    parameters: baseDraft.parameters,
    createdAt,
  });

  if (!persisted) {
    // Đọc lại nguồn khi bị TOCTOU race để ném đúng mã lỗi (403/409/404).
    const latest = await deps.remixRepository.findRemixSourceBySceneId(trimmedId);
    assertRemixEligible(latest, actor.subscriptionPlan);
    throw new AppError(ERROR_CODE.ERR_SCENE_NOT_FOUND, 404, 'The requested scene does not exist.');
  }

  return {
    httpStatus: 201,
    body: { remixedSceneDraft: { id: newSceneId, ...baseDraft }, requiresProToSave: false },
  };
}
