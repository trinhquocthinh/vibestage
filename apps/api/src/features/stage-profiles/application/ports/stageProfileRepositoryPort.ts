import type {
  ScenePresetTier,
  SceneStatus,
  StageBlockStatus,
  StageGridSpan,
  StageProfileStatus,
} from '@vibestage/contracts';

interface StageBlockRecord {
  readonly id: string;
  readonly profileId: string;
  readonly sceneId: string;
  readonly gridSpan: StageGridSpan;
  readonly orderIndex: number;
  readonly targetUrl: string | null;
  readonly status: StageBlockStatus;
  readonly createdAt: string;
}

export interface StageProfileRecord {
  readonly id: string;
  readonly ownerId: string;
  readonly handle: string;
  readonly displayName: string;
  readonly bio: string | null;
  readonly hideFooterBadge: boolean;
  readonly ogPosterR2Key: string | null;
  readonly status: StageProfileStatus;
  readonly viewCount: number;
  readonly blocks: readonly StageBlockRecord[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

interface StageProfileHandleMatch {
  readonly id: string;
  readonly ownerId: string;
  readonly handle: string;
}

export interface StageSceneOwnershipRecord {
  readonly id: string;
  readonly ownerId: string;
  readonly status: SceneStatus;
  readonly presetTier: ScenePresetTier;
}

export interface OwnerSceneSummaryRecord {
  readonly sceneId: string;
  readonly title: string;
  readonly presetId: string;
  readonly status: SceneStatus;
  readonly remixCount: number;
  readonly posterR2Key: string | null;
}

interface UpsertStageProfileBlockWrite {
  readonly id: string;
  readonly sceneId: string;
  readonly gridSpan: StageGridSpan;
  readonly orderIndex: number;
  readonly targetUrl: string | null;
  readonly status: StageBlockStatus;
  readonly createdAt: string;
}

export interface UpsertStageProfileWithBlocksInput {
  readonly id: string;
  readonly ownerId: string;
  readonly handle: string;
  readonly displayName: string;
  readonly bio: string | null;
  readonly hideFooterBadge: boolean;
  readonly ogPosterR2Key: string | null;
  readonly status: 'draft' | 'published';
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly blocks: readonly UpsertStageProfileBlockWrite[];
}

// Cổng trừu tượng thao tác D1 cho StageProfile, StageBlock, revoked_handles và danh sách cảnh chủ sở hữu (SPEC-007, SPEC-015).
export interface StageProfileRepositoryPort {
  findByOwnerId(ownerId: string): Promise<StageProfileRecord | null>;
  findByHandle(handle: string): Promise<StageProfileHandleMatch | null>;
  isHandleRevoked(handle: string): Promise<boolean>;
  findScenesByIds(sceneIds: readonly string[]): Promise<readonly StageSceneOwnershipRecord[]>;
  listOwnerScenesWithSummary(ownerId: string): Promise<readonly OwnerSceneSummaryRecord[]>;
  upsertProfileWithBlocks(input: UpsertStageProfileWithBlocksInput): Promise<StageProfileRecord>;
}
