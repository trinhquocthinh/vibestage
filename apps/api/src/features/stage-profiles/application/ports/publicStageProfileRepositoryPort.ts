import type {
  ParameterGroups,
  SceneParameterValueMap,
  ScenePresetTier,
  StageGridSpan,
  StageProfileStatus,
  SubscriptionPlan,
} from '@vibestage/contracts';

// Bản ghi khối cảnh công khai đã lọc stage_blocks.status='published' & scenes.status='published' (SPEC-008).
export interface PublicStageBlockRecord {
  readonly id: string;
  readonly sceneId: string;
  readonly title: string;
  readonly presetId: string;
  readonly presetSlug: string;
  readonly presetTier: ScenePresetTier;
  readonly presetSchemaVersion: number;
  readonly presetParameterGroups: ParameterGroups;
  readonly sceneSchemaVersion: number;
  readonly parameters: SceneParameterValueMap;
  readonly allowRemix: boolean;
  readonly gridSpan: StageGridSpan;
  readonly orderIndex: number;
  readonly targetUrl: string | null;
  readonly posterR2Key: string | null;
  readonly posterWidth: number | null;
  readonly posterHeight: number | null;
}

// Bản ghi hồ sơ công khai kèm gói & trạng thái tài khoản chủ sở hữu để đánh giá BR-031, BR-032, BR-052.
export interface PublicStageProfileRecord {
  readonly id: string;
  readonly handle: string;
  readonly displayName: string;
  readonly bio: string | null;
  readonly hideFooterBadge: boolean;
  readonly ogPosterR2Key: string | null;
  readonly status: StageProfileStatus;
  readonly ownerPlan: SubscriptionPlan;
  readonly ownerAccountStatus: 'active' | 'suspended';
  readonly blocks: readonly PublicStageBlockRecord[];
}

// Cổng đọc hồ sơ StageProfile công khai theo handle và tăng bộ đếm lượt xem ẩn danh (SPEC-008, SPEC-015).
export interface PublicStageProfileRepositoryPort {
  findPublicStageByHandle(normalizedHandle: string): Promise<PublicStageProfileRecord | null>;
  incrementViewCount(profileId: string): Promise<void>;
}
