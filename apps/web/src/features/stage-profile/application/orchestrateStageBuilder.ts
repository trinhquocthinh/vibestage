import {
  ERROR_CODE,
  validateSafeUrl,
  validateStageHandle,
  type MyStageProfileSceneItem,
  type StageProfileDto,
  type SubscriptionPlan,
  type UserProfileDto,
} from '@vibestage/contracts';
import { formatWebError } from '@web/shared/i18n/webI18n.js';
import {
  computeStageBlockQuota,
  createInitialBuilderDraft,
  type StageBuilderDraft,
  type StageBuilderFieldErrors,
  type StageBuilderQuotaInfo,
} from '../domain/stageBuilderState.js';
import { formatBuilderCodeError, mapBuilderApiErrorToFields } from './builderI18n.js';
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
export type { StageBuilderDraft, StageBuilderQuotaInfo };

const LOGIN_PATH = '/login?next=%2Fbuilder' as const;
const ONBOARDING_PATH = '/onboarding/terms?next=%2Fbuilder' as const;
export type StageBuilderLoadResult =
  | { readonly status: 'unauthenticated'; readonly redirectPath: typeof LOGIN_PATH | typeof ONBOARDING_PATH }
  | (Omit<StageBuilderReadyState, 'kind' | 'errors' | 'notice' | 'isSubmitting'> & {
      readonly status: 'ready';
    })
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
      readonly redirectPath?: typeof LOGIN_PATH;
    };

export function toPageStateFromLoad(r: StageBuilderLoadResult): StageBuilderPageState | null {
  if (r.status === 'unauthenticated') return null;
  if (r.status === 'error') return { kind: 'error', code: r.code, message: r.message };
  return { ...r, kind: 'ready', errors: {}, notice: null, isSubmitting: false };
}
export function computeQuotaFromPageState(s: StageBuilderPageState): StageBuilderQuotaInfo | null {
  if (s.kind !== 'ready') return null;
  const pub = s.profile ? s.profile.blocks.filter((b) => b.status === 'published').length : 0;
  return computeStageBlockQuota(s.user.subscriptionPlan, pub, s.draft.blocks.length);
}
export function applyStageSubmitOutcome(
  prev: StageBuilderPageState,
  o: StageBuilderSubmitResult,
): StageBuilderPageState {
  if (prev.kind !== 'ready') return prev;
  return o.ok
    ? {
        ...prev,
        profile: o.profile,
        profileViews: o.profile.viewCount,
        draft: o.draft,
        errors: {},
        notice: o.notice,
        isSubmitting: false,
      }
    : { ...prev, errors: o.errors, notice: null, isSubmitting: false };
}

// Kiểm tra nhanh định dạng và từ khóa dự trữ của handle ngay khi nhập (TC-021, BR-028).
export function validateHandleInline(rawHandle: string): string | null {
  const result = validateStageHandle(rawHandle);
  return result.ok ? null : `${ERROR_CODE.ERR_HANDLE_RESERVED_OR_TAKEN} — ${result.reason}`;
}

function toClientFailure(error: unknown, fallback: string) {
  if (error instanceof StageBuilderClientError) {
    return error.httpStatus === 401 || error.code === ERROR_CODE.ERR_UNAUTHORIZED
      ? { unauth: true as const }
      : {
          unauth: false as const,
          code: error.code,
          message: error.message.trim() || formatWebError(error.code, fallback),
        };
  }
  return {
    unauth: false as const,
    code: ERROR_CODE.ERR_INTERNAL,
    message: error instanceof Error ? error.message : fallback,
  };
}

// Nạp phiên đăng nhập và dữ liệu hồ sơ/cảnh cho /builder; chuyển về onboarding hoặc login nếu chưa sẵn sàng.
export async function loadStageBuilderSession(port: StageBuilderPort): Promise<StageBuilderLoadResult> {
  try {
    const session = await port.getSession();
    if (!session.authenticated || !session.user) {
      return {
        status: 'unauthenticated',
        redirectPath: session.pendingRegistration ? ONBOARDING_PATH : LOGIN_PATH,
      };
    }
    const stageData = await port.getMyStageProfile();
    return {
      status: 'ready',
      user: session.user,
      profile: stageData.profile,
      profileViews: stageData.profileViews,
      scenes: stageData.scenes,
      draft: createInitialBuilderDraft(stageData.profile, session.user.displayName),
    };
  } catch (error: unknown) {
    const fail = toClientFailure(error, 'Unable to load Stage Profile Builder.');
    return fail.unauth
      ? { status: 'unauthenticated', redirectPath: LOGIN_PATH }
      : { status: 'error', code: fail.code, message: fail.message };
  }
}

function validateStageProfileBeforeSubmit(
  draft: StageBuilderDraft,
  targetStatus: 'draft' | 'published',
): StageBuilderFieldErrors | null {
  const errors: Record<string, unknown> = {};
  const handle = validateHandleInline(draft.handle);
  if (handle) errors.handle = handle;
  const nameLen = draft.displayName.trim().length;
  if (nameLen === 0) errors.displayName = 'Display name is required.';
  else if (nameLen > 60) errors.displayName = 'Display name must be at most 60 characters.';
  if (draft.bio.length > 280) errors.bio = 'Short bio must be at most 280 characters.';
  const blockTargetUrls: Record<string, string> = {};
  const unsafeUrlMsg = formatBuilderCodeError(ERROR_CODE.ERR_UNSAFE_TARGET_URL);
  for (const b of draft.blocks) {
    if (!validateSafeUrl(b.targetUrl).ok) {
      blockTargetUrls[b.sceneId] = unsafeUrlMsg;
    }
  }
  if (Object.keys(blockTargetUrls).length > 0) {
    errors.blockTargetUrls = blockTargetUrls;
    errors.blocks = unsafeUrlMsg;
  } else if (targetStatus === 'published' && draft.blocks.length === 0) {
    errors.blocks = formatBuilderCodeError(ERROR_CODE.ERR_EMPTY_PUBLISHED_STAGE);
  }
  return Object.keys(errors).length > 0 ? (errors as StageBuilderFieldErrors) : null;
}

async function renderPublishOgBlob(
  port: StageBuilderPort,
  draft: StageBuilderDraft,
  firstBlock: StageBuilderDraft['blocks'][number] | undefined,
  scenes: readonly MyStageProfileSceneItem[],
  hideBadge: boolean,
  hasExistingOg: boolean,
): Promise<Blob | null | string> {
  const heroPosterUrl = firstBlock
    ? (scenes.find((s) => s.sceneId === firstBlock.sceneId)?.posterUrl ?? null)
    : null;
  try {
    return await port.renderOgPoster({
      displayName: draft.displayName.trim(),
      handle: draft.handle.trim().toLowerCase(),
      showFooterBadge: !hideBadge,
      heroPosterUrl,
    });
  } catch {
    return hasExistingOg ? null : formatBuilderCodeError(ERROR_CODE.ERR_POSTER_REQUIRED);
  }
}

// Lưu nháp hoặc công bố StageProfile, đồng nhất thứ tự orderIndex cho ảnh OG 1200x630 & payload API (BR-031).
export async function submitStageProfile(
  port: StageBuilderPort,
  draft: StageBuilderDraft,
  targetStatus: 'draft' | 'published',
  actorPlan: SubscriptionPlan,
  scenes: readonly MyStageProfileSceneItem[] = [],
  hasExistingOgPoster = false,
): Promise<StageBuilderSubmitResult> {
  const clientErrors = validateStageProfileBeforeSubmit(draft, targetStatus);
  if (clientErrors) return { ok: false, errors: clientErrors };
  const sorted = [...draft.blocks].sort((a, b) => a.orderIndex - b.orderIndex);
  const hideBadge = actorPlan === 'pro' ? draft.hideFooterBadge : false;
  let ogBlob: Blob | null = null;
  if (targetStatus === 'published') {
    const rendered = await renderPublishOgBlob(
      port,
      draft,
      sorted[0],
      scenes,
      hideBadge,
      hasExistingOgPoster,
    );
    if (typeof rendered === 'string') return { ok: false, errors: { form: rendered } };
    ogBlob = rendered;
  }
  try {
    const payload = {
      handle: draft.handle.trim().toLowerCase(),
      displayName: draft.displayName.trim(),
      bio: draft.bio.trim() || null,
      hideFooterBadge: hideBadge,
      targetStatus,
      blocks: sorted.map((b, i) => ({
        sceneId: b.sceneId,
        gridSpan: b.gridSpan,
        orderIndex: i,
        targetUrl: b.targetUrl.trim() || null,
      })),
    };
    const saved = ogBlob
      ? await port.upsertMyStageProfile(payload, ogBlob)
      : await port.upsertMyStageProfile(payload);
    const notice =
      targetStatus === 'published'
        ? `Stage profile /stages/${saved.handle} is now live.`
        : 'Draft stage profile saved.';
    return { ok: true, profile: saved, draft: createInitialBuilderDraft(saved, saved.displayName), notice };
  } catch (error: unknown) {
    const fail = toClientFailure(
      error,
      'Unable to save stage profile. Please check your connection and retry.',
    );
    if (fail.unauth) return { ok: false, errors: {}, redirectPath: LOGIN_PATH };
    const errors =
      error instanceof StageBuilderClientError
        ? mapBuilderApiErrorToFields(fail.code, fail.message)
        : { form: fail.message };
    return { ok: false, errors };
  }
}
