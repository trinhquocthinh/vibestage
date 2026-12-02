import {
  ERROR_CODE,
  migrateSceneParameters,
  SCENE_PRESET_TIER,
  STAGE_PROFILE_STATUS,
  SUBSCRIPTION_PLAN,
  validateSafeUrl,
  type PresetParameterMigrationStep,
  type PublicStageBlockDto,
  type PublicStageViewDto,
  type SceneParameterValueMap,
} from '@vibestage/contracts';
import { AppError } from '@api/shared/errors/AppError.js';
import type {
  PublicStageBlockRecord,
  PublicStageProfileRepositoryPort,
} from './ports/publicStageProfileRepositoryPort.js';

const PUBLIC_HANDLE_INPUT_PATTERN = /^[A-Za-z0-9-]{3,30}$/;

export interface GetPublicStageProfileOptions {
  readonly countView?: boolean;
  readonly customMigrations?: Readonly<Record<string, readonly PresetParameterMigrationStep[]>>;
}

function notAvailableError(): AppError {
  return new AppError(ERROR_CODE.ERR_STAGE_NOT_AVAILABLE, 404, 'This stage is not available.');
}

function resolveBlockParameters(
  block: PublicStageBlockRecord,
  customMigrations?: Readonly<Record<string, readonly PresetParameterMigrationStep[]>>,
): { readonly schemaVersion: number; readonly parameters: SceneParameterValueMap } {
  if (block.sceneSchemaVersion === block.presetSchemaVersion) {
    return { schemaVersion: block.sceneSchemaVersion, parameters: block.parameters };
  }
  const migrated = migrateSceneParameters({
    presetId: block.presetId,
    fromVersion: block.sceneSchemaVersion,
    targetVersion: block.presetSchemaVersion,
    targetParameterGroups: block.presetParameterGroups,
    parameters: { ...block.parameters },
    customMigrations,
  });
  if (!migrated.ok) {
    throw new AppError(
      migrated.errorCode,
      migrated.errorCode === ERROR_CODE.ERR_SCHEMA_MIGRATION_MISSING ? 500 : 422,
      migrated.message,
    );
  }
  return { schemaVersion: block.presetSchemaVersion, parameters: migrated.parameters };
}

function mapPublicBlock(
  block: PublicStageBlockRecord,
  isProOwner: boolean,
  customMigrations?: Readonly<Record<string, readonly PresetParameterMigrationStep[]>>,
): PublicStageBlockDto {
  const { schemaVersion, parameters } = resolveBlockParameters(block, customMigrations);
  const safeTarget = validateSafeUrl(block.targetUrl);
  return {
    id: block.id,
    sceneId: block.sceneId,
    title: block.title,
    presetId: block.presetId,
    presetSlug: block.presetSlug,
    presetTier: block.presetTier,
    schemaVersion,
    parameters,
    allowRemix: isProOwner ? block.allowRemix : true,
    gridSpan: block.gridSpan,
    orderIndex: block.orderIndex,
    targetUrl: safeTarget.ok ? safeTarget.url : null,
    posterUrl: block.posterR2Key ? `/media/${block.posterR2Key}` : null,
    posterWidth: block.posterWidth,
    posterHeight: block.posterHeight,
  };
}

// Truy xuất hồ sơ công khai theo handle (SPEC-008, BR-015, BR-029..032, BR-041, BR-045, BR-052) và tăng view_count ẩn danh.
export async function getPublicStageProfile(
  rawHandle: string,
  repo: PublicStageProfileRepositoryPort,
  options?: GetPublicStageProfileOptions,
): Promise<PublicStageViewDto> {
  const trimmed = rawHandle.trim();
  if (!PUBLIC_HANDLE_INPUT_PATTERN.test(trimmed)) {
    throw notAvailableError();
  }

  const profile = await repo.findPublicStageByHandle(trimmed.toLowerCase());
  if (
    !profile ||
    profile.status !== STAGE_PROFILE_STATUS.PUBLISHED ||
    profile.ownerAccountStatus !== 'active'
  ) {
    throw notAvailableError();
  }

  const isProOwner = profile.ownerPlan === SUBSCRIPTION_PLAN.PRO;
  const visibleBlocks = isProOwner
    ? profile.blocks
    : profile.blocks.filter((b) => b.presetTier !== SCENE_PRESET_TIER.PRO);
  if (visibleBlocks.length === 0) {
    throw notAvailableError();
  }

  const blocks = visibleBlocks.map((block) => mapPublicBlock(block, isProOwner, options?.customMigrations));

  if (options?.countView === true) {
    try {
      await repo.incrementViewCount(profile.id);
    } catch {
      // Tăng lượt xem là best-effort, tuyệt đối không làm hỏng phản hồi công khai.
    }
  }

  return {
    handle: profile.handle,
    displayName: profile.displayName,
    bio: profile.bio,
    showFooterBadge: !isProOwner || !profile.hideFooterBadge,
    ogPosterUrl: profile.ogPosterR2Key ? `/media/${profile.ogPosterR2Key}` : null,
    blocks,
  };
}
