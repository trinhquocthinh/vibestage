import type { SceneDto } from '@vibestage/contracts';

const TRANSIENT_DRAFT_STORAGE_KEY = 'vs_transient_scene_draft_v1';
const STUDIO_HANDOFF_STORAGE_KEY = 'vs_studio_auth_handoff_v1';
const STUDIO_HANDOFF_TTL_MS = 10 * 60 * 1000;

export interface StoredTransientSceneDraft {
  readonly presetId: string;
  readonly presetSlug: string;
  readonly presetName: string;
  readonly presetTier: 'free' | 'pro';
  readonly schemaVersion?: number | undefined;
  readonly title: string;
  readonly parameters: Readonly<Record<string, string | number | boolean>>;
  readonly savedAtMs: number;
}

export interface StoredStudioAuthHandoff {
  readonly presetId: string;
  readonly presetSlug: string;
  readonly title: string;
  readonly parameters: Readonly<Record<string, string | number | boolean>>;
  readonly promotedScene: SceneDto | null;
  readonly draftPromotionWarning: 'ERR_PRO_PLAN_REQUIRED' | null;
}

function getBrowserSessionStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function readBrowserTransientDraftRaw(): string | null {
  const storage = getBrowserSessionStorage();
  if (!storage) return null;
  try {
    return storage.getItem(TRANSIENT_DRAFT_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function readBrowserTransientDraft(nowMs = Date.now()): StoredTransientSceneDraft | null {
  const raw = readBrowserTransientDraftRaw();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredTransientSceneDraft>;
    if (
      typeof parsed.presetId !== 'string' ||
      typeof parsed.presetSlug !== 'string' ||
      typeof parsed.title !== 'string' ||
      typeof parsed.savedAtMs !== 'number' ||
      nowMs - parsed.savedAtMs > 24 * 60 * 60 * 1000 ||
      !parsed.parameters ||
      typeof parsed.parameters !== 'object'
    ) {
      return null;
    }
    return parsed as StoredTransientSceneDraft;
  } catch {
    return null;
  }
}

export function writeBrowserTransientDraft(draft: StoredTransientSceneDraft): void {
  const storage = getBrowserSessionStorage();
  if (!storage) return;
  try {
    storage.setItem(TRANSIENT_DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Bỏ qua lỗi khi sessionStorage bị khóa ở chế độ ẩn danh nghiêm ngặt.
  }
}

export function clearBrowserTransientDraft(): void {
  const storage = getBrowserSessionStorage();
  if (!storage) return;
  try {
    storage.removeItem(TRANSIENT_DRAFT_STORAGE_KEY);
  } catch {
    // Bỏ qua lỗi trình duyệt.
  }
}

export function writeBrowserStudioHandoff(handoff: StoredStudioAuthHandoff, nowMs = Date.now()): void {
  const storage = getBrowserSessionStorage();
  if (!storage) return;
  try {
    storage.setItem(STUDIO_HANDOFF_STORAGE_KEY, JSON.stringify({ ...handoff, savedAtMs: nowMs }));
  } catch {
    // Bỏ qua lỗi trình duyệt.
  }
}

export function consumeBrowserStudioHandoff(nowMs = Date.now()): StoredStudioAuthHandoff | null {
  const storage = getBrowserSessionStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(STUDIO_HANDOFF_STORAGE_KEY);
    storage.removeItem(STUDIO_HANDOFF_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (
      typeof parsed.presetId !== 'string' ||
      typeof parsed.presetSlug !== 'string' ||
      typeof parsed.title !== 'string' ||
      !parsed.parameters ||
      typeof parsed.parameters !== 'object' ||
      typeof parsed.savedAtMs !== 'number' ||
      nowMs - parsed.savedAtMs > STUDIO_HANDOFF_TTL_MS
    ) {
      return null;
    }
    return {
      presetId: parsed.presetId,
      presetSlug: parsed.presetSlug,
      title: parsed.title,
      parameters: parsed.parameters as Readonly<Record<string, string | number | boolean>>,
      promotedScene: (parsed.promotedScene as SceneDto | null) ?? null,
      draftPromotionWarning:
        parsed.draftPromotionWarning === 'ERR_PRO_PLAN_REQUIRED' ? 'ERR_PRO_PLAN_REQUIRED' : null,
    };
  } catch {
    return null;
  }
}
