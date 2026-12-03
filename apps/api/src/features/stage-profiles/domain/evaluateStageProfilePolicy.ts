import { AppError, ERROR_CODE } from '@api/shared/errors/AppError.js';

type StageProfileStatusValue = 'draft' | 'published' | 'suspended';
type StageBlockStatusValue = 'published' | 'archived_by_downgrade';
type StageGridSpanValue = '1x1' | '2x1' | '2x2';
type SceneStatusValue = 'draft' | 'published' | 'archived_by_downgrade' | 'suspended';
type SubscriptionPlanValue = 'free' | 'pro';

export interface StageBlockPolicyInput {
  readonly sceneId: string;
  readonly gridSpan: StageGridSpanValue;
  readonly orderIndex: number;
  readonly targetUrl: string | null;
}

interface ExistingStageProfileForPolicy {
  readonly status: StageProfileStatusValue;
  readonly blocks: readonly { readonly status: StageBlockStatusValue }[];
}

interface ScenePolicySnapshot {
  readonly id: string;
  readonly ownerId: string;
  readonly status: SceneStatusValue;
  readonly presetTier: SubscriptionPlanValue;
}

export interface EvaluateStageProfilePolicyInput {
  readonly actorUserId: string;
  readonly subscriptionPlan: SubscriptionPlanValue;
  readonly targetStatus: 'draft' | 'published';
  readonly hideFooterBadge: boolean;
  readonly maxActiveStageBlocks: number;
  readonly existingProfile: ExistingStageProfileForPolicy | null;
  readonly hasOgPoster?: boolean;
  readonly blocks: readonly StageBlockPolicyInput[];
  readonly scenesById: ReadonlyMap<string, ScenePolicySnapshot>;
}

export interface StageProfilePolicyDecision {
  readonly nextStatus: 'draft' | 'published';
  readonly effectiveHideFooterBadge: boolean;
  readonly effectiveMaxBlocks: number;
  readonly normalizedBlocks: readonly StageBlockPolicyInput[];
}

function assertNoDuplicateScenes(blocks: readonly StageBlockPolicyInput[]): void {
  const seen = new Set<string>();
  for (const block of blocks) {
    if (seen.has(block.sceneId)) {
      throw new AppError(
        ERROR_CODE.ERR_BAD_REQUEST,
        400,
        'Duplicate scene blocks are not allowed in a stage profile.',
      );
    }
    seen.add(block.sceneId);
  }
}

function assertOwnedPublishableScenes(
  actorUserId: string,
  subscriptionPlan: SubscriptionPlanValue,
  blocks: readonly StageBlockPolicyInput[],
  scenesById: ReadonlyMap<string, ScenePolicySnapshot>,
): void {
  for (const block of blocks) {
    const scene = scenesById.get(block.sceneId);
    if (!scene) {
      throw new AppError(ERROR_CODE.ERR_SCENE_NOT_FOUND, 404, 'The requested scene does not exist.');
    }
    if (scene.ownerId !== actorUserId) {
      throw new AppError(
        ERROR_CODE.ERR_FORBIDDEN_NOT_OWNER,
        403,
        'You do not have permission to modify or view this resource.',
      );
    }
    if (scene.status === 'suspended') {
      throw new AppError(
        ERROR_CODE.ERR_RESOURCE_SUSPENDED,
        403,
        'This resource has been suspended due to a policy violation.',
      );
    }
    if (scene.status === 'archived_by_downgrade') {
      throw new AppError(
        ERROR_CODE.ERR_PRO_PLAN_REQUIRED,
        403,
        'This feature requires an active Pro subscription.',
      );
    }
    if (scene.status !== 'published') {
      throw new AppError(
        ERROR_CODE.ERR_INVALID_SCENE_PARAMETER,
        422,
        'Only published scenes can be added to a stage profile.',
      );
    }
    if (scene.presetTier === 'pro' && subscriptionPlan !== 'pro') {
      throw new AppError(
        ERROR_CODE.ERR_PRO_PLAN_REQUIRED,
        403,
        'This feature requires an active Pro subscription.',
      );
    }
  }
}

// Đánh giá toàn bộ luật nghiệp vụ lưu/công bố StageProfile & bảo lưu grandfathered (SPEC-007, BR-012..014, BR-029, BR-031).
export function evaluateStageProfilePolicy(
  input: EvaluateStageProfilePolicyInput,
): StageProfilePolicyDecision {
  if (input.existingProfile?.status === 'suspended') {
    throw new AppError(
      ERROR_CODE.ERR_RESOURCE_SUSPENDED,
      403,
      'This resource has been suspended due to a policy violation.',
    );
  }

  assertNoDuplicateScenes(input.blocks);

  // Chỉ tính các khối hiện có ở trạng thái 'published' vào hạn mức bảo lưu grandfathered (không tính archived_by_downgrade).
  const currentGrandfatheredCount = input.existingProfile
    ? input.existingProfile.blocks.filter((block) => block.status === 'published').length
    : 0;
  const effectiveMaxBlocks = Math.max(input.maxActiveStageBlocks, currentGrandfatheredCount);

  if (input.blocks.length > effectiveMaxBlocks) {
    throw new AppError(
      ERROR_CODE.ERR_STAGE_BLOCK_QUOTA_EXCEEDED,
      403,
      'You have reached the maximum number of active profile blocks on your plan.',
    );
  }

  assertOwnedPublishableScenes(input.actorUserId, input.subscriptionPlan, input.blocks, input.scenesById);

  if (input.targetStatus === 'published' && input.blocks.length < 1) {
    throw new AppError(
      ERROR_CODE.ERR_EMPTY_PUBLISHED_STAGE,
      422,
      'Add at least one published scene block before publishing your profile.',
    );
  }

  if (input.targetStatus === 'published' && !input.hasOgPoster) {
    throw new AppError(
      ERROR_CODE.ERR_POSTER_REQUIRED,
      422,
      'An OpenGraph preview image is required before publishing your stage profile.',
    );
  }

  const effectiveHideFooterBadge = input.subscriptionPlan === 'pro' ? Boolean(input.hideFooterBadge) : false;
  const normalizedBlocks = input.blocks
    .map((block, index) => ({ block, index }))
    .sort((a, b) => a.block.orderIndex - b.block.orderIndex || a.index - b.index)
    .map((entry) => entry.block);

  return {
    nextStatus: input.targetStatus,
    effectiveHideFooterBadge,
    effectiveMaxBlocks,
    normalizedBlocks,
  };
}
