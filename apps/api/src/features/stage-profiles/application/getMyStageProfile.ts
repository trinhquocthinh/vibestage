import type { MyStageProfileResponse, StageProfileDto } from '@vibestage/contracts';
import type { AuthenticatedActor } from '@api/shared/auth/resolveAuthenticatedActor.js';
import type { StageProfileRecord, StageProfileRepositoryPort } from './ports/stageProfileRepositoryPort.js';

export interface GetMyStageProfileInput {
  readonly actor: AuthenticatedActor;
}

export interface GetMyStageProfileDeps {
  readonly stageProfileRepository: StageProfileRepositoryPort;
}

// Chuyển đổi bản ghi StageProfileRecord thành DTO chuẩn cho phản hồi HTTP.
export function toStageProfileDto(record: StageProfileRecord): StageProfileDto {
  return {
    id: record.id,
    ownerId: record.ownerId,
    handle: record.handle,
    displayName: record.displayName,
    bio: record.bio,
    hideFooterBadge: record.hideFooterBadge,
    ogPosterR2Key: record.ogPosterR2Key,
    ogPosterUrl: record.ogPosterR2Key ? `/media/${record.ogPosterR2Key}` : null,
    status: record.status,
    viewCount: record.viewCount,
    blocks: record.blocks.map((block) => ({
      id: block.id,
      sceneId: block.sceneId,
      gridSpan: block.gridSpan,
      orderIndex: block.orderIndex,
      targetUrl: block.targetUrl,
      status: block.status,
      createdAt: block.createdAt,
    })),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

// Use case đọc hồ sơ cá nhân, tổng lượt xem không định danh và danh sách cảnh kèm lượt remix (SPEC-007, SPEC-015).
export async function getMyStageProfile(
  input: GetMyStageProfileInput,
  deps: GetMyStageProfileDeps,
): Promise<MyStageProfileResponse> {
  const [profile, sceneRows] = await Promise.all([
    deps.stageProfileRepository.findByOwnerId(input.actor.userId),
    deps.stageProfileRepository.listOwnerScenesWithSummary(input.actor.userId),
  ]);

  return {
    profile: profile ? toStageProfileDto(profile) : null,
    profileViews: profile?.viewCount ?? 0,
    scenes: sceneRows.map((scene) => ({
      sceneId: scene.sceneId,
      title: scene.title,
      presetId: scene.presetId,
      status: scene.status,
      remixCount: scene.remixCount,
      posterUrl: scene.posterR2Key ? `/media/${scene.posterR2Key}` : null,
    })),
  };
}
