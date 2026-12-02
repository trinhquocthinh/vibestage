import {
  ERROR_CODE,
  validateSafeUrl,
  validateStageHandle,
  type MyStageProfileSceneItem,
  type StageProfileDto,
  type SubscriptionPlan,
  type UserProfileDto,
} from '@vibestage/contracts';
import {
  computeStageBlockQuota,
  createInitialBuilderDraft,
  mapStageProfileErrorToFields,
  type StageBuilderDraft,
  type StageBuilderFieldErrors,
  type StageBuilderQuotaInfo,
} from '../domain/stageBuilderState.js';
import { StageBuilderClientError, type StageBuilderPort } from './ports/stageBuilderPort.js';

export interface StageBuilderReadyState {
  readonly kind: 'ready';
  readonly user: UserProfileDto;
  readonly profile: StageProfileDto | null;
  readonly profileViews: number;
  readonly scenes: readonly MyStageProfileSceneItem[];
  readonly draft: StageBuilderDraft;
  readonly errors: StageBuilderFieldErrors;
  readonly notice: string | null;
  readonly isSubmitting: boolean;
}

export type StageBuilderPageState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'error'; readonly code: string; readonly message: string }
  | StageBuilderReadyState;

// Chuyển đổi kết quả nạp phiên thành trạng thái trang /builder.
export function toPageStateFromLoad(result: StageBuilderLoadResult): StageBuilderPageState | null {
  if (result.status === 'unauthenticated') return null;
  if (result.status === 'error') return { kind: 'error', code: result.code, message: result.message };
  return {
    kind: 'ready',
    user: result.user,
    profile: result.profile,
    profileViews: result.profileViews,
    scenes: result.scenes,
    draft: result.draft,
    errors: {},
    notice: null,
    isSubmitting: false,
  };
}

// Tính hạn mức khối từ trạng thái màn hình hiện tại.
export function computeQuotaFromPageState(state: StageBuilderPageState): StageBuilderQuotaInfo | null {
  if (state.kind !== 'ready') return null;
  const published = state.profile ? state.profile.blocks.filter((b) => b.status === 'published').length : 0;
  return computeStageBlockQuota(state.user.subscriptionPlan, published, state.draft.blocks.length);
}

// Áp dụng kết quả submitStageProfile vào trạng thái màn hình /builder.
export function applyStageSubmitOutcome(
  prev: StageBuilderPageState,
  outcome: StageBuilderSubmitResult,
): StageBuilderPageState {
  if (prev.kind !== 'ready') return prev;
  return outcome.ok
    ? {
        ...prev,
        profile: outcome.profile,
        profileViews: outcome.profile.viewCount,
        draft: outcome.draft,
        errors: {},
        notice: outcome.notice,
        isSubmitting: false,
      }
    : { ...prev, errors: outcome.errors, notice: null, isSubmitting: false };
}

export type { StageBuilderDraft, StageBuilderQuotaInfo };

const BUILDER_LOGIN_REDIRECT = '/login?next=%2Fbuilder' as const;
const BUILDER_ONBOARDING_REDIRECT = '/onboarding/terms?next=%2Fbuilder' as const;
type StageBuilderRedirectPath = typeof BUILDER_LOGIN_REDIRECT | typeof BUILDER_ONBOARDING_REDIRECT;
const MAX_DISPLAY_NAME_LENGTH = 60;
const MAX_BIO_LENGTH = 280;

export type StageBuilderLoadResult =
  | { readonly status: 'unauthenticated'; readonly redirectPath: StageBuilderRedirectPath }
  | {
      readonly status: 'ready';
      readonly user: UserProfileDto;
      readonly profile: StageProfileDto | null;
      readonly profileViews: number;
      readonly scenes: readonly MyStageProfileSceneItem[];
      readonly draft: StageBuilderDraft;
    }
  | { readonly status: 'error'; readonly code: string; readonly message: string };

type StageBuilderSubmitResult =
  | {
      readonly ok: true;
      readonly profile: StageProfileDto;
      readonly draft: StageBuilderDraft;
      readonly notice: string;
    }
  | {
      readonly ok: false;
      readonly errors: StageBuilderFieldErrors;
      readonly redirectPath?: typeof BUILDER_LOGIN_REDIRECT;
    };

// Kiểm tra nhanh định dạng và từ khóa dự trữ của handle ngay khi nhập (TC-021, BR-028).
export function validateHandleInline(rawHandle: string): string | null {
  const result = validateStageHandle(rawHandle);
  if (result.ok) return null;
  return `${ERROR_CODE.ERR_HANDLE_RESERVED_OR_TAKEN} — ${result.reason}`;
}

// Nạp phiên đăng nhập và dữ liệu hồ sơ/cảnh cho /builder; chuyển về onboarding hoặc login nếu chưa sẵn sàng.
export async function loadStageBuilderSession(port: StageBuilderPort): Promise<StageBuilderLoadResult> {
  try {
    const session = await port.getSession();
    if (!session.authenticated || !session.user) {
      return {
        status: 'unauthenticated',
        redirectPath: session.pendingRegistration ? BUILDER_ONBOARDING_REDIRECT : BUILDER_LOGIN_REDIRECT,
      };
    }
    const stageData = await port.getMyStageProfile();
    const draft = createInitialBuilderDraft(stageData.profile, session.user.displayName);
    return {
      status: 'ready',
      user: session.user,
      profile: stageData.profile,
      profileViews: stageData.profileViews,
      scenes: stageData.scenes,
      draft,
    };
  } catch (error: unknown) {
    if (error instanceof StageBuilderClientError) {
      if (error.httpStatus === 401 || error.code === ERROR_CODE.ERR_UNAUTHORIZED) {
        return { status: 'unauthenticated', redirectPath: BUILDER_LOGIN_REDIRECT };
      }
      return { status: 'error', code: error.code, message: error.message };
    }
    return {
      status: 'error',
      code: ERROR_CODE.ERR_INTERNAL,
      message: error instanceof Error ? error.message : 'Unable to load Stage Profile Builder.',
    };
  }
}

// Kiểm tra hợp lệ toàn bộ biểu mẫu phía client trước khi gửi PUT /api/v1/stage-profiles/me.
function validateStageProfileBeforeSubmit(
  draft: StageBuilderDraft,
  targetStatus: 'draft' | 'published',
): StageBuilderFieldErrors | null {
  const handleError = validateHandleInline(draft.handle);
  const trimmedName = draft.displayName.trim();
  const displayNameError =
    trimmedName.length === 0
      ? 'Display name is required.'
      : trimmedName.length > MAX_DISPLAY_NAME_LENGTH
        ? `Display name must be at most ${MAX_DISPLAY_NAME_LENGTH} characters.`
        : undefined;
  const bioError =
    draft.bio.length > MAX_BIO_LENGTH ? `Short bio must be at most ${MAX_BIO_LENGTH} characters.` : undefined;

  const blockTargetUrls: Record<string, string> = {};
  for (const block of draft.blocks) {
    const urlCheck = validateSafeUrl(block.targetUrl);
    if (!urlCheck.ok) {
      blockTargetUrls[block.sceneId] =
        `${ERROR_CODE.ERR_UNSAFE_TARGET_URL} — Only safe https:// or mailto: links are allowed.`;
    }
  }

  let blocksError: string | undefined;
  if (Object.keys(blockTargetUrls).length > 0) {
    blocksError = `${ERROR_CODE.ERR_UNSAFE_TARGET_URL} — Fix unsafe block links before saving.`;
  } else if (targetStatus === 'published' && draft.blocks.length === 0) {
    blocksError = `${ERROR_CODE.ERR_EMPTY_PUBLISHED_STAGE} — Add at least one published scene block before publishing.`;
  }

  if (!handleError && !displayNameError && !bioError && !blocksError) {
    return null;
  }

  return {
    ...(handleError ? { handle: handleError } : {}),
    ...(displayNameError ? { displayName: displayNameError } : {}),
    ...(bioError ? { bio: bioError } : {}),
    ...(blocksError ? { blocks: blocksError } : {}),
    ...(Object.keys(blockTargetUrls).length > 0 ? { blockTargetUrls } : {}),
  };
}

// Lưu nháp hoặc công bố StageProfile, tự ép hideFooterBadge = false cho gói free (BR-031).
export async function submitStageProfile(
  port: StageBuilderPort,
  draft: StageBuilderDraft,
  targetStatus: 'draft' | 'published',
  actorPlan: SubscriptionPlan,
): Promise<StageBuilderSubmitResult> {
  const clientErrors = validateStageProfileBeforeSubmit(draft, targetStatus);
  if (clientErrors) {
    return { ok: false, errors: clientErrors };
  }

  try {
    const trimmedBio = draft.bio.trim();
    const saved = await port.upsertMyStageProfile({
      handle: draft.handle.trim().toLowerCase(),
      displayName: draft.displayName.trim(),
      bio: trimmedBio.length > 0 ? trimmedBio : null,
      hideFooterBadge: actorPlan === 'pro' ? draft.hideFooterBadge : false,
      targetStatus,
      blocks: draft.blocks.map((block, index) => ({
        sceneId: block.sceneId,
        gridSpan: block.gridSpan,
        orderIndex: index,
        targetUrl: block.targetUrl.trim().length > 0 ? block.targetUrl.trim() : null,
      })),
    });
    return {
      ok: true,
      profile: saved,
      draft: createInitialBuilderDraft(saved, saved.displayName),
      notice:
        targetStatus === 'published'
          ? `Stage profile /stages/${saved.handle} is now live.`
          : 'Draft stage profile saved.',
    };
  } catch (error: unknown) {
    if (error instanceof StageBuilderClientError) {
      if (error.httpStatus === 401 || error.code === ERROR_CODE.ERR_UNAUTHORIZED) {
        return { ok: false, errors: {}, redirectPath: BUILDER_LOGIN_REDIRECT };
      }
      return { ok: false, errors: mapStageProfileErrorToFields(error.code, error.message) };
    }
    return {
      ok: false,
      errors: { form: 'Unable to save stage profile. Please check your connection and retry.' },
    };
  }
}
