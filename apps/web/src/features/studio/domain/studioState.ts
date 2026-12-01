// Hạt nhân trạng thái thuần của Studio Workbench (không phụ thuộc framework hay package ngoài).
const DEFAULT_STUDIO_PRESET_SLUG = '3d-tilt-card';

type StudioStatus = 'loading' | 'empty' | 'ready' | 'error';
export type StudioParamValue = string | number | boolean;

export type StudioParamDefinition =
  | {
      readonly type: 'string';
      readonly key: string;
      readonly label: string;
      readonly defaultValue: string;
      readonly minLength?: number | undefined;
      readonly maxLength: number;
    }
  | { readonly type: 'color'; readonly key: string; readonly label: string; readonly defaultValue: string }
  | {
      readonly type: 'number';
      readonly key: string;
      readonly label: string;
      readonly defaultValue: number;
      readonly min: number;
      readonly max: number;
      readonly step?: number | undefined;
    }
  | { readonly type: 'boolean'; readonly key: string; readonly label: string; readonly defaultValue: boolean }
  | {
      readonly type: 'media_asset';
      readonly key: string;
      readonly label: string;
      readonly defaultValue: string;
    };

export interface StudioParamGroup {
  readonly key: string;
  readonly label: string;
  readonly parameters: readonly StudioParamDefinition[];
}

export interface PresetCatalogItem {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly category: string;
  readonly tier: 'free' | 'pro';
  readonly status: 'draft' | 'active' | 'deprecated';
  readonly schemaVersion: number;
  readonly thumbnailUrl: string | null;
  readonly parameterGroups: readonly StudioParamGroup[];
}

export interface StudioSessionIdentity {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
  readonly subscriptionPlan: 'free' | 'pro';
}

interface PublishedPosterSnapshot {
  readonly url: string;
  readonly r2Key: string;
  readonly contentHash: string;
  readonly width: number;
  readonly height: number;
  readonly updatedAt: string;
}

export interface PublishedSceneSnapshot {
  readonly id: string;
  readonly title: string;
  readonly status: 'draft' | 'published' | 'archived_by_downgrade' | 'suspended';
  readonly poster: PublishedPosterSnapshot | null;
  readonly updatedAt: string;
}

export interface StudioEditorState {
  readonly status: StudioStatus;
  readonly presets: readonly PresetCatalogItem[];
  readonly activePreset: PresetCatalogItem | null;
  readonly sceneId: string | null;
  readonly title: string;
  readonly titleError: string | null;
  readonly validParameters: Readonly<Record<string, StudioParamValue>>;
  readonly draftInputs: Readonly<Record<string, StudioParamValue>>;
  readonly fieldErrors: Readonly<Record<string, string>>;
  readonly loadError: string | null;
  readonly isPublishing: boolean;
  readonly publishError: string | null;
  readonly handoffNotice: string | null;
  readonly sessionUser: StudioSessionIdentity | null;
  readonly publishedScene: PublishedSceneSnapshot | null;
}

export type TitleValidationResult =
  { readonly ok: true; readonly value: string } | { readonly ok: false; readonly error: string };

export function selectDefaultStudioPreset(
  presets: readonly PresetCatalogItem[],
  preferredPresetRef?: string | null,
): PresetCatalogItem | null {
  if (presets.length === 0) return null;
  const trimmedRef = preferredPresetRef?.trim();
  if (trimmedRef) {
    const matched = presets.find((item) => item.id === trimmedRef || item.slug === trimmedRef);
    if (matched) return matched;
  }
  return presets.find((item) => item.slug === DEFAULT_STUDIO_PRESET_SLUG) ?? presets[0] ?? null;
}

export function validateDraftTitle(rawTitle: string): TitleValidationResult {
  const trimmed = rawTitle.trim();
  if (trimmed.length === 0) return { ok: false, error: 'Scene title is required.' };
  if (trimmed.length > 100) return { ok: false, error: 'Scene title must be 100 characters or fewer.' };
  return { ok: true, value: trimmed };
}

export function createInitialStudioState(): StudioEditorState {
  return {
    status: 'loading',
    presets: [],
    activePreset: null,
    sceneId: null,
    title: '',
    titleError: null,
    validParameters: {},
    draftInputs: {},
    fieldErrors: {},
    loadError: null,
    isPublishing: false,
    publishError: null,
    handoffNotice: null,
    sessionUser: null,
    publishedScene: null,
  };
}

export function applyCatalogLoaded(
  state: StudioEditorState,
  presets: readonly PresetCatalogItem[],
  defaultParameters: Readonly<Record<string, StudioParamValue>>,
  preferredPresetRef?: string | null,
): StudioEditorState {
  const activePreset = selectDefaultStudioPreset(presets, preferredPresetRef);
  if (!activePreset) {
    return { ...state, status: 'empty', presets: [], activePreset: null, loadError: null };
  }
  return {
    ...state,
    status: 'ready',
    presets: [...presets],
    activePreset,
    sceneId: null,
    title: activePreset.name,
    titleError: null,
    validParameters: { ...defaultParameters },
    draftInputs: { ...defaultParameters },
    fieldErrors: {},
    loadError: null,
    publishError: null,
    handoffNotice: null,
    publishedScene: null,
  };
}

export function applyRestoredSceneDraft(
  state: StudioEditorState,
  restore: {
    readonly title?: string;
    readonly parameters?: Readonly<Record<string, StudioParamValue>>;
    readonly promotedScene?: PublishedSceneSnapshot | null;
    readonly sessionUser?: StudioSessionIdentity | null;
    readonly handoffNotice?: string | null;
  },
): StudioEditorState {
  const nextParams = restore.parameters ? { ...restore.parameters } : state.validParameters;
  return {
    ...state,
    sceneId: restore.promotedScene?.id ?? state.sceneId,
    title: restore.title && restore.title.trim().length > 0 ? restore.title : state.title,
    validParameters: nextParams,
    draftInputs: nextParams,
    publishedScene: restore.promotedScene !== undefined ? restore.promotedScene : state.publishedScene,
    sessionUser: restore.sessionUser !== undefined ? restore.sessionUser : state.sessionUser,
    handoffNotice: restore.handoffNotice !== undefined ? restore.handoffNotice : state.handoffNotice,
  };
}

export function applyCatalogError(state: StudioEditorState, errorMessage: string): StudioEditorState {
  return { ...state, status: 'error', activePreset: null, loadError: errorMessage };
}

export function applyTitleChange(state: StudioEditorState, rawTitle: string): StudioEditorState {
  const validation = validateDraftTitle(rawTitle);
  return {
    ...state,
    title: rawTitle,
    titleError: validation.ok ? null : validation.error,
    publishError: null,
  };
}

export function applyParamChange(
  state: StudioEditorState,
  paramKey: string,
  rawValue: StudioParamValue,
  nextValidParameters: Readonly<Record<string, StudioParamValue>>,
  fieldErrors: Readonly<Record<string, string>>,
): StudioEditorState {
  return {
    ...state,
    draftInputs: { ...state.draftInputs, [paramKey]: rawValue },
    validParameters: { ...nextValidParameters },
    fieldErrors: { ...fieldErrors },
    publishError: null,
  };
}

export function applyPublishStart(state: StudioEditorState): StudioEditorState {
  return { ...state, isPublishing: true, publishError: null };
}

export function applyPublishSuccess(
  state: StudioEditorState,
  publishedScene: PublishedSceneSnapshot,
  sessionUser: StudioSessionIdentity | null,
): StudioEditorState {
  return {
    ...state,
    isPublishing: false,
    publishError: null,
    sceneId: publishedScene.id,
    publishedScene,
    sessionUser: sessionUser ?? state.sessionUser,
  };
}

export function applyPublishFailure(
  state: StudioEditorState,
  errorMessage: string,
  titleError?: string | null,
): StudioEditorState {
  return {
    ...state,
    isPublishing: false,
    publishError: errorMessage,
    titleError: titleError !== undefined ? titleError : state.titleError,
  };
}
