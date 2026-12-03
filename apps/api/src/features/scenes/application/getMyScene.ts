import { ERROR_CODE, type PresetParameterMigrationStep, type SceneDto } from '@vibestage/contracts';
import { AppError } from '@api/shared/errors/AppError.js';
import type { ScenePresetRepositoryPort } from './ports/scenePresetRepositoryPort.js';
import type { SceneRepositoryPort } from './ports/sceneRepositoryPort.js';
import { toSceneDto, upgradeExistingSceneParameters } from './scenePersistenceHelpers.js';

interface GetMySceneActor {
  readonly userId: string;
}

interface GetMySceneDeps {
  readonly sceneRepository: SceneRepositoryPort;
  readonly presetRepository: ScenePresetRepositoryPort;
  readonly presetMigrations?: Readonly<Record<string, readonly PresetParameterMigrationStep[]>> | undefined;
}

// Đọc chi tiết 1 Scene thuộc quyền sở hữu của người dùng và nâng schemaVersion cũ nếu cần (SPEC-006, BR-018, BR-049).
export async function getMyScene(
  actor: GetMySceneActor,
  sceneId: string,
  deps: GetMySceneDeps,
): Promise<SceneDto> {
  const existing = await deps.sceneRepository.findSceneById(sceneId);
  if (!existing) {
    throw new AppError(ERROR_CODE.ERR_SCENE_NOT_FOUND, 404, 'The requested scene does not exist.');
  }
  if (existing.ownerId !== actor.userId) {
    throw new AppError(
      ERROR_CODE.ERR_FORBIDDEN_NOT_OWNER,
      403,
      'You do not have permission to access this scene.',
    );
  }
  const preset = await deps.presetRepository.findPresetById(existing.presetId);
  if (preset && existing.schemaVersion !== preset.schemaVersion) {
    const upgradedParameters = upgradeExistingSceneParameters(existing, preset, deps.presetMigrations);
    return toSceneDto({
      ...existing,
      schemaVersion: preset.schemaVersion,
      parameters: upgradedParameters,
    });
  }
  return toSceneDto(existing);
}
