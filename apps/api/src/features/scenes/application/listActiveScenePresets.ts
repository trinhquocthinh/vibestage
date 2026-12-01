import {
  getRegisteredPresetMigrations,
  validatePresetMigrationChain,
  type ListScenePresetsQueryDto,
  type ListScenePresetsResponseDto,
  type ScenePresetSummaryDto,
} from '@vibestage/contracts';
import { filterPublishablePresets } from '../domain/filterPublishablePresets.js';
import type { ScenePresetRecord, ScenePresetRepositoryPort } from './ports/scenePresetRepositoryPort.js';

function toSummaryDto(record: ScenePresetRecord): ScenePresetSummaryDto {
  return {
    id: record.id,
    slug: record.slug,
    name: record.nameEn,
    category: record.category,
    tier: record.tier,
    status: record.status,
    schemaVersion: record.schemaVersion,
    thumbnailUrl: record.thumbnailUrl,
    parameterGroups: record.parameterGroups,
    heroKeyframe: record.heroKeyframe,
  };
}

function hasCompleteSchemaMigrationChain(record: ScenePresetRecord): boolean {
  return validatePresetMigrationChain({
    presetId: record.id,
    targetVersion: record.schemaVersion,
    steps: getRegisteredPresetMigrations(record.id),
  }).ok;
}

// Use case liệt kê kho mẫu cảnh đang hoạt động, đã xác thực bản quyền và đủ chuỗi nâng cấp schema (SPEC-001, BR-049).
export async function listActiveScenePresets(
  query: ListScenePresetsQueryDto,
  repository: ScenePresetRepositoryPort,
): Promise<ListScenePresetsResponseDto> {
  const allPresets = await repository.listAllPresets();
  const publishable = filterPublishablePresets(allPresets, {
    category: query.category,
    tier: query.tier,
  }).filter(hasCompleteSchemaMigrationChain);

  return {
    items: publishable.map(toSummaryDto),
  };
}
