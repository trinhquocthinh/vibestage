import type {
  ListScenePresetsQueryDto,
  ListScenePresetsResponseDto,
  ScenePresetSummaryDto,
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

// Use case liệt kê kho mẫu cảnh đang hoạt động và đã xác thực bản quyền (SPEC-001).
export async function listActiveScenePresets(
  query: ListScenePresetsQueryDto,
  repository: ScenePresetRepositoryPort,
): Promise<ListScenePresetsResponseDto> {
  const allPresets = await repository.listAllPresets();
  const publishable = filterPublishablePresets(allPresets, {
    category: query.category,
    tier: query.tier,
  });

  return {
    items: publishable.map(toSummaryDto),
  };
}
