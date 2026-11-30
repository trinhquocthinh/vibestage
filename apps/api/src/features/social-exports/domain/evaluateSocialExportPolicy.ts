import { AppError, ERROR_CODE } from '@api/shared/errors/AppError.js';

type SocialExportPlan = 'guest' | 'free' | 'pro';
type SocialExportAspectRatio = '1:1' | '4:5' | '16:9';
type SocialExportScale = '1x' | '2x' | '4x';
type SocialExportSignatureMode = 'platform_badge' | 'custom_handle' | 'none';

interface SocialExportPresetSnapshot {
  readonly id: string;
  readonly tier: 'free' | 'pro';
  readonly status: 'draft' | 'active' | 'deprecated';
  readonly licenseVerified: boolean;
}

interface SocialExportQuotaLimits {
  readonly maxDailySocialExports: number;
  readonly maxCarouselSlides: number;
  readonly maxDailyExportsPerNetwork?: number | undefined;
}

export type CustomHandleValidationSnapshot =
  { readonly ok: true; readonly handle: string } | { readonly ok: false; readonly reason: string };

export interface EvaluateSocialExportPolicyInput {
  readonly plan: SocialExportPlan;
  readonly preset: SocialExportPresetSnapshot | null;
  readonly aspectRatio: SocialExportAspectRatio;
  readonly scale: SocialExportScale;
  readonly requestedSlideCount?: number | undefined;
  readonly slidesLength?: number | undefined;
  readonly signatureMode?: SocialExportSignatureMode | undefined;
  readonly customHandleValidation?: CustomHandleValidationSnapshot | undefined;
  readonly quotaPolicy: SocialExportQuotaLimits;
  readonly currentExportCount: number;
  readonly currentNetworkExportCount?: number | undefined;
}

export interface EvaluateSocialExportPolicyResult {
  readonly slideCount: number;
  readonly effectiveSignature: {
    readonly mode: SocialExportSignatureMode;
    readonly customHandle: string | null;
  };
  readonly resolutionPx: {
    readonly width: number;
    readonly height: number;
  };
  readonly remainingDailyQuota: number;
}

const BASE_RESOLUTION_PX: Record<
  SocialExportAspectRatio,
  { readonly width: number; readonly height: number }
> = {
  '1:1': { width: 1080, height: 1080 },
  '4:5': { width: 1080, height: 1350 },
  '16:9': { width: 1920, height: 1080 },
};

const SCALE_FACTOR: Record<SocialExportScale, number> = {
  '1x': 1,
  '2x': 2,
  '4x': 4,
};

function resolveSlideCount(input: EvaluateSocialExportPolicyInput): number {
  const slideCount = input.slidesLength !== undefined ? input.slidesLength : input.requestedSlideCount;
  if (slideCount === undefined) {
    throw new AppError(ERROR_CODE.ERR_BAD_REQUEST, 400, 'Slide count or slides list is required.');
  }
  if (!Number.isInteger(slideCount) || slideCount < 1 || slideCount > input.quotaPolicy.maxCarouselSlides) {
    throw new AppError(
      ERROR_CODE.ERR_CAROUSEL_SLIDE_LIMIT,
      422,
      `Carousel exports support between 1 and ${input.quotaPolicy.maxCarouselSlides} slides.`,
    );
  }
  return slideCount;
}

function resolveEffectiveSignature(
  plan: SocialExportPlan,
  requestedMode: SocialExportSignatureMode | undefined,
  customHandleValidation: CustomHandleValidationSnapshot | undefined,
): { readonly mode: SocialExportSignatureMode; readonly customHandle: string | null } {
  if (plan !== 'pro') {
    return { mode: 'platform_badge', customHandle: null };
  }
  const mode = requestedMode ?? 'platform_badge';
  if (mode === 'none' || mode === 'platform_badge') {
    return { mode, customHandle: null };
  }
  if (!customHandleValidation || !customHandleValidation.ok) {
    throw new AppError(
      ERROR_CODE.ERR_INVALID_SIGNATURE_HANDLE,
      422,
      customHandleValidation?.reason ?? 'Custom corner signature handle is invalid.',
    );
  }
  return { mode: 'custom_handle', customHandle: customHandleValidation.handle };
}

function resolveRemainingDailyQuota(input: EvaluateSocialExportPolicyInput): number {
  if (input.currentExportCount >= input.quotaPolicy.maxDailySocialExports) {
    throw new AppError(
      ERROR_CODE.ERR_DAILY_QUOTA_EXCEEDED,
      429,
      'Daily social export quota has been reached. Quota resets at 00:00 UTC.',
    );
  }
  const actorRemaining = input.quotaPolicy.maxDailySocialExports - input.currentExportCount;
  if (
    input.plan === 'guest' &&
    input.currentNetworkExportCount !== undefined &&
    input.quotaPolicy.maxDailyExportsPerNetwork !== undefined
  ) {
    if (input.currentNetworkExportCount >= input.quotaPolicy.maxDailyExportsPerNetwork) {
      throw new AppError(
        ERROR_CODE.ERR_DAILY_QUOTA_EXCEEDED,
        429,
        'Daily social export quota has been reached. Quota resets at 00:00 UTC.',
      );
    }
    return Math.min(
      actorRemaining,
      input.quotaPolicy.maxDailyExportsPerNetwork - input.currentNetworkExportCount,
    );
  }
  return actorRemaining;
}

// Đánh giá toàn bộ tập luật miền trước khi cấp quyền xuất SocialExport (SPEC-005, BR-006, BR-009, BR-022..BR-026, BR-056).
export function evaluateSocialExportPolicy(
  input: EvaluateSocialExportPolicyInput,
): EvaluateSocialExportPolicyResult {
  if (!input.preset || !input.preset.licenseVerified || input.preset.status === 'draft') {
    throw new AppError(ERROR_CODE.ERR_PRESET_NOT_FOUND, 404, 'The selected scene preset could not be found.');
  }

  const slideCount = resolveSlideCount(input);

  if (input.plan !== 'pro' && (input.preset.tier === 'pro' || input.scale !== '1x')) {
    throw new AppError(
      ERROR_CODE.ERR_PRO_PLAN_REQUIRED,
      403,
      'This export option requires an active Pro plan.',
    );
  }

  const effectiveSignature = resolveEffectiveSignature(
    input.plan,
    input.signatureMode,
    input.customHandleValidation,
  );
  const remainingDailyQuota = resolveRemainingDailyQuota(input);

  const base = BASE_RESOLUTION_PX[input.aspectRatio];
  const factor = SCALE_FACTOR[input.scale];
  return {
    slideCount,
    effectiveSignature,
    resolutionPx: { width: base.width * factor, height: base.height * factor },
    remainingDailyQuota,
  };
}
