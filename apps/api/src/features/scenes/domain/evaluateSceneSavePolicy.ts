import { AppError, ERROR_CODE } from '@api/shared/errors/AppError.js';

interface ExistingScenePolicyState {
  readonly ownerId: string;
  readonly status: 'draft' | 'published' | 'archived_by_downgrade' | 'suspended';
}

export interface EvaluateSceneSavePolicyInput {
  readonly mode: 'create' | 'update';
  readonly actorId: string;
  readonly actorPlan: 'free' | 'pro';
  readonly presetStatus: 'draft' | 'active' | 'deprecated';
  readonly presetTier: 'free' | 'pro';
  readonly presetLicenseVerified: boolean;
  readonly targetStatus: 'draft' | 'published';
  readonly parametersChanged: boolean;
  readonly hasNewPoster: boolean;
  readonly hasExistingPoster: boolean;
  readonly existingScene?: ExistingScenePolicyState;
}

export interface SceneSavePolicyDecision {
  readonly requiresNewPoster: boolean;
  readonly nextStatus: 'draft' | 'published';
}

// Đánh giá tập luật miền cho thao tác tạo/cập nhật/công bố Scene (SPEC-006, BR-006, BR-008, BR-015, BR-018).
export function evaluateSceneSavePolicy(input: EvaluateSceneSavePolicyInput): SceneSavePolicyDecision {
  if (input.mode === 'update') {
    if (!input.existingScene || input.existingScene.ownerId !== input.actorId) {
      throw new AppError(
        ERROR_CODE.ERR_FORBIDDEN_NOT_OWNER,
        403,
        'You do not have permission to modify or view this resource.',
      );
    }
    if (input.existingScene.status === 'suspended') {
      throw new AppError(
        ERROR_CODE.ERR_RESOURCE_SUSPENDED,
        403,
        'This resource has been suspended due to a policy violation.',
      );
    }
  } else {
    if (input.presetStatus === 'deprecated') {
      throw new AppError(
        ERROR_CODE.ERR_PRESET_DEPRECATED,
        409,
        'This preset is retired and cannot be used for new scenes.',
      );
    }
    if (input.presetStatus !== 'active' || !input.presetLicenseVerified) {
      throw new AppError(
        ERROR_CODE.ERR_PRESET_NOT_FOUND,
        404,
        'The selected scene preset could not be found.',
      );
    }
  }

  if (input.presetTier === 'pro' && input.actorPlan !== 'pro') {
    throw new AppError(ERROR_CODE.ERR_PRO_PLAN_REQUIRED, 403, 'This feature requires an active Pro plan.');
  }

  const isPublishingTransition =
    input.targetStatus === 'published' && input.existingScene?.status !== 'published';
  const isPublishedParamChange =
    input.targetStatus === 'published' &&
    input.existingScene?.status === 'published' &&
    (input.parametersChanged || !input.hasExistingPoster);

  const requiresNewPoster = isPublishingTransition || isPublishedParamChange;
  if (requiresNewPoster && !input.hasNewPoster) {
    throw new AppError(
      ERROR_CODE.ERR_POSTER_REQUIRED,
      422,
      'A static preview poster is required before publishing a scene.',
    );
  }

  return {
    requiresNewPoster,
    nextStatus: input.targetStatus,
  };
}
