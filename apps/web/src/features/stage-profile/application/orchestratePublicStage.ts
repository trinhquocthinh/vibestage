import { EN_STAGE_MESSAGES, type InterfaceLocale } from '@vibestage/contracts/i18n';
import {
  ERROR_CODE,
  PRODUCT_EVENT_NAME,
  validateSafeUrl,
  type PublicStageViewDto,
  type RemixedSceneDraftDto,
} from '@vibestage/contracts/public';
import { createWebTranslator, formatWebError } from '@web/shared/i18n/webI18n.js';
import {
  buildInitialsMonogram,
  isValidPublicHandleFormat,
  resolveSafeBlockLink as formatSafeBlockLink,
  resolveSafePosterUrl,
  type SafeBlockLink,
} from '../domain/publicStagePolicy.js';
import { PublicStageClientError, type PublicStageApiPort } from './ports/publicStagePort.js';

export { buildInitialsMonogram, resolveSafePosterUrl };

const REMIX_SCENE_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const REMIX_RESUME_DEDUP_TTL_MS = 3_000;
const REMIX_INTENT_STORAGE_KEY = 'vs_remix_resume_intent_v1';
const REMIX_INTENT_TTL_MS = 10 * 60 * 1000;
const recentRemixResumeClaims = new Map<string, number>();

// Phòng thủ chiều hiển thị (BR-045): kiểm chặt qua validateSafeUrl (chặn domain độc hại, IP nội bộ, mailto chèn header) rồi mới định dạng nhãn.
export function resolveSafeBlockLink(rawUrl: string | null): SafeBlockLink | null {
  const checked = validateSafeUrl(rawUrl);
  if (!checked.ok || !checked.url) return null;
  return formatSafeBlockLink(checked.url);
}

export type PublicStageLoadState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly profile: PublicStageViewDto }
  | { readonly status: 'not_found'; readonly code: string }
  | { readonly status: 'error'; readonly message: string };

export type RemixPublicStageOutcome =
  | { readonly status: 'navigate'; readonly targetPath: string; readonly completed: true }
  | { readonly status: 'redirect_login'; readonly targetPath: string }
  | { readonly status: 'error'; readonly code: string; readonly message: string };

export interface RemixPublicStageSceneInput {
  readonly handle: string;
  readonly sceneId: string;
  readonly port: PublicStageApiPort;
  readonly locale?: InterfaceLocale | undefined;
  readonly writeProPreviewHandoff?: (draft: RemixedSceneDraftDto) => Promise<void> | void;
}

// Điều phối tải hồ sơ Stage công khai /stages/:handle (SPEC-008, TC-026).
export async function loadPublicStageProfile(
  rawHandle: string,
  port: PublicStageApiPort,
  locale?: InterfaceLocale,
): Promise<PublicStageLoadState> {
  const trimmed = rawHandle.trim();
  if (!isValidPublicHandleFormat(trimmed)) {
    return { status: 'not_found', code: ERROR_CODE.ERR_STAGE_NOT_AVAILABLE };
  }

  try {
    const profile = await port.getPublicStage(trimmed.toLowerCase());
    return { status: 'ready', profile };
  } catch (error: unknown) {
    if (error instanceof PublicStageClientError) {
      if (error.status === 404 || error.code === ERROR_CODE.ERR_STAGE_NOT_AVAILABLE) {
        return { status: 'not_found', code: ERROR_CODE.ERR_STAGE_NOT_AVAILABLE };
      }
      const detail = error.message.trim() || formatWebError(error.code, undefined, locale);
      return { status: 'error', message: `${error.code} — ${detail}` };
    }
    const tStage = createWebTranslator(EN_STAGE_MESSAGES, locale);
    return { status: 'error', message: tStage('loadErrorFallback') };
  }
}

function buildRemixLoginRedirectPath(handle: string, sceneId: string): string {
  const returnPath = `/stages/${encodeURIComponent(handle)}?remix=${encodeURIComponent(sceneId)}`;
  return `/login?next=${encodeURIComponent(returnPath)}&ref=remix`;
}

export function extractPendingRemixSceneId(search: string): string | null {
  if (!search) return null;
  const candidate = new URLSearchParams(search).get('remix')?.trim() ?? '';
  return REMIX_SCENE_ID_PATTERN.test(candidate) ? candidate : null;
}

// Khóa vi-TTL chống StrictMode chạy hiệu ứng kép gọi POST /remix 2 lần khi vừa đăng nhập quay lại (TC-059).
export function claimRemixResumeOnce(handle: string, sceneId: string, nowMs = Date.now()): boolean {
  const key = `${handle.toLowerCase()}:${sceneId}`;
  const prev = recentRemixResumeClaims.get(key);
  if (prev !== undefined && nowMs - prev < REMIX_RESUME_DEDUP_TTL_MS) {
    return false;
  }
  recentRemixResumeClaims.set(key, nowMs);
  return true;
}

export function releaseRemixResumeClaim(handle: string, sceneId: string): void {
  recentRemixResumeClaims.delete(`${handle.toLowerCase()}:${sceneId}`);
}

function getSessionStorageSafe(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

// Lưu ý định Remix ngắn hạn (TTL 10 phút) trước khi chuyển /login để chặn confused-deputy qua URL ?remix= (BR-032).
export function saveRemixResumeIntent(handle: string, sceneId: string, nowMs = Date.now()): void {
  const storage = getSessionStorageSafe();
  if (!storage) return;
  try {
    storage.setItem(
      REMIX_INTENT_STORAGE_KEY,
      JSON.stringify({ handle: handle.toLowerCase(), sceneId, savedAtMs: nowMs }),
    );
  } catch {
    // Bỏ qua lỗi khi sessionStorage bị khóa.
  }
}

export function consumeRemixResumeIntent(handle: string, sceneId: string, nowMs = Date.now()): boolean {
  const storage = getSessionStorageSafe();
  if (!storage) return false;
  try {
    const raw = storage.getItem(REMIX_INTENT_STORAGE_KEY);
    storage.removeItem(REMIX_INTENT_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { handle?: unknown; sceneId?: unknown; savedAtMs?: unknown };
    return (
      typeof parsed.handle === 'string' &&
      parsed.handle === handle.toLowerCase() &&
      parsed.sceneId === sceneId &&
      typeof parsed.savedAtMs === 'number' &&
      nowMs - parsed.savedAtMs <= REMIX_INTENT_TTL_MS
    );
  } catch {
    return false;
  }
}

// Dynamic import giúp giữ 0 KB Zod ở đường dẫn tải ban đầu /stages/:handle (NFR-1, TC-054).
async function writeDefaultProPreviewHandoff(draft: RemixedSceneDraftDto): Promise<void> {
  const { writeBrowserStudioHandoff } = await import('@web/shared/auth/browserDraftStorage.js');
  writeBrowserStudioHandoff({
    presetId: draft.presetId,
    presetSlug: draft.presetSlug,
    title: draft.title,
    parameters: draft.parameters,
    promotedScene: null,
    draftPromotionWarning: ERROR_CODE.ERR_PRO_PLAN_REQUIRED,
  });
}

export function trackRemixStageEvent(kind: 'clicked' | 'completed', presetId?: string): void {
  const eventName =
    kind === 'clicked' ? PRODUCT_EVENT_NAME.REMIX_CLICKED : PRODUCT_EVENT_NAME.REMIX_COMPLETED;
  void import('@web/shared/analytics/trackEvent.js').then(({ trackEvent }) => {
    trackEvent(eventName, { ...(presetId ? { presetId } : {}), ref: 'remix' });
  });
}

// Điều phối 3 kịch bản bấm Remix: 201 -> /scenes/:id, 200 Pro -> handoff + /studio/:slug, 401 -> /login?next=...&ref=remix (SPEC-009, TC-059).
export async function remixPublicStageScene(
  input: RemixPublicStageSceneInput,
): Promise<RemixPublicStageOutcome> {
  try {
    const response = await input.port.remixPublicScene(input.sceneId);
    const { remixedSceneDraft, requiresProToSave } = response;
    if (!requiresProToSave && remixedSceneDraft.id) {
      return {
        status: 'navigate',
        targetPath: `/scenes/${encodeURIComponent(remixedSceneDraft.id)}`,
        completed: true,
      };
    }
    const writeHandoff = input.writeProPreviewHandoff ?? writeDefaultProPreviewHandoff;
    await writeHandoff(remixedSceneDraft);
    return {
      status: 'navigate',
      targetPath: `/studio/${encodeURIComponent(remixedSceneDraft.presetSlug)}`,
      completed: true,
    };
  } catch (error: unknown) {
    if (error instanceof PublicStageClientError) {
      if (error.status === 401 || error.code === ERROR_CODE.ERR_UNAUTHORIZED) {
        return {
          status: 'redirect_login',
          targetPath: buildRemixLoginRedirectPath(input.handle, input.sceneId),
        };
      }
      const detail = error.message.trim() || formatWebError(error.code, undefined, input.locale);
      return { status: 'error', code: error.code, message: detail };
    }
    const tStage = createWebTranslator(EN_STAGE_MESSAGES, input.locale);
    return {
      status: 'error',
      code: ERROR_CODE.ERR_INTERNAL,
      message: tStage('remixGenericError'),
    };
  }
}
