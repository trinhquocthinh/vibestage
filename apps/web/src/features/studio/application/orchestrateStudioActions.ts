import {
  extractDefaultSceneParameters,
  validateSceneParameters,
  type ParameterGroups,
  type SceneDto,
  type SceneParameterValueMap,
} from '@vibestage/contracts';
import { applyPresetSelection } from '../domain/applyPresetSelection.js';
import {
  applyCatalogError,
  applyCatalogLoaded,
  createInitialStudioState,
  selectDefaultStudioPreset,
  validateDraftTitle,
  type PresetCatalogItem,
  type StudioEditorState,
  type StudioParamValue,
  type StudioSessionIdentity,
} from '../domain/studioState.js';
import { StudioApiError, type StudioApiPort } from './ports/studioApiPort.js';
import type { MountedStudioScene } from './ports/studioScenePort.js';
import {
  restoreStudioDraftFromContext,
  toPublishedSceneSnapshot,
  type StudioLoadRestoreContext,
} from './restoreStudioDraft.js';

export type {
  PresetCatalogItem,
  PublishedSceneSnapshot,
  StudioEditorState,
  StudioParamDefinition,
  StudioParamGroup,
  StudioParamValue,
} from '../domain/studioState.js';
export type { StudioLoadRestoreContext };

interface TransientDraftCapture {
  readonly presetId: string;
  readonly presetSlug: string;
  readonly presetName: string;
  readonly presetTier: 'free' | 'pro';
  readonly schemaVersion: number;
  readonly title: string;
  readonly parameters: Readonly<Record<string, StudioParamValue>>;
}

interface ParameterEditSyncResult {
  readonly ok: boolean;
  readonly validParameters: SceneParameterValueMap;
  readonly draftInputs: Readonly<Record<string, StudioParamValue>>;
  readonly fieldErrors: Readonly<Record<string, string>>;
}

interface PublishStudioSceneInput {
  readonly activePreset: PresetCatalogItem | null;
  readonly sceneId: string | null;
  readonly title: string;
  readonly validParameters: Readonly<Record<string, StudioParamValue>>;
  readonly fieldErrors: Readonly<Record<string, string>>;
  readonly sessionUser: StudioSessionIdentity | null;
}

type PublishStudioSceneResult =
  | { readonly ok: true; readonly scene: SceneDto; readonly sessionUser: StudioSessionIdentity }
  | { readonly ok: false; readonly requiresAuth: true; readonly transientDraft: TransientDraftCapture }
  | {
      readonly ok: false;
      readonly requiresAuth?: false | undefined;
      readonly errorMessage: string;
      readonly titleError?: string | null;
    };

const ERR_CODE_PREFIX_RE = /^ERR_[A-Z0-9_]+:/;

export function formatStudioError(error: unknown, fallback: string): string {
  if (error instanceof StudioApiError) {
    return `${error.code}: ${error.message}`;
  }
  if (error instanceof Error && error.message.trim().length > 0) {
    const message = error.message.trim();
    return ERR_CODE_PREFIX_RE.test(message) ? message : `ERR_INTERNAL: ${message}`;
  }
  return fallback;
}

export const toPublishedSnapshot = toPublishedSceneSnapshot;

// Tải kho mẫu công khai từ Worker D1, kiểm phiên người dùng và khôi phục transientDraft nếu vừa quay lại từ OAuth.
export async function loadInitialStudioCatalog(
  apiPort: StudioApiPort,
  preferredPresetRef?: string | null,
  restoreContext?: StudioLoadRestoreContext,
): Promise<StudioEditorState> {
  const initial = createInitialStudioState();
  try {
    const [presets, sessionUser] = await Promise.all([
      apiPort.listPresets(),
      apiPort.getSessionUser().catch(() => null),
    ]);
    const chosen = selectDefaultStudioPreset(presets, preferredPresetRef);
    if (!chosen) {
      return applyCatalogLoaded(initial, [], {}, preferredPresetRef);
    }
    const defaults = extractDefaultSceneParameters(chosen.parameterGroups as ParameterGroups);
    const baseState = applyCatalogLoaded(initial, presets, defaults, preferredPresetRef);
    return restoreStudioDraftFromContext(baseState, chosen, sessionUser, apiPort, restoreContext);
  } catch (error: unknown) {
    return applyCatalogError(initial, formatStudioError(error, 'Unable to load scene presets.'));
  }
}

// Chuyển sang một mẫu cảnh khác trong danh mục hiện có và nạp lại tham số mặc định theo contracts.
export function selectStudioPreset(state: StudioEditorState, presetId: string): StudioEditorState {
  if (state.activePreset?.id === presetId) return state;
  const nextPreset = state.presets.find((item) => item.id === presetId);
  if (!nextPreset) return state;
  const defaults = extractDefaultSceneParameters(nextPreset.parameterGroups as ParameterGroups);
  return applyPresetSelection(state, nextPreset, defaults);
}

// Kiểm tra tham số qua contracts trước khi đồng bộ xuống SceneEngine; lỗi TC-004 giữ nguyên lastValidParameters.
export function validateAndSyncParameterEdit(
  preset: PresetCatalogItem,
  currentValidParams: Readonly<Record<string, StudioParamValue>>,
  currentDraftInputs: Readonly<Record<string, StudioParamValue>>,
  paramKey: string,
  rawValue: StudioParamValue,
  sceneHandle: MountedStudioScene | null,
): ParameterEditSyncResult {
  const groups = preset.parameterGroups as ParameterGroups;
  const nextDraftInputs: Record<string, StudioParamValue> = { ...currentDraftInputs, [paramKey]: rawValue };
  const singleCandidate: Record<string, unknown> = { ...currentValidParams, [paramKey]: rawValue };
  const singleResult = validateSceneParameters(groups, singleCandidate, { ...currentValidParams });

  if (!singleResult.ok) {
    const draftCheck = validateSceneParameters(groups, nextDraftInputs, singleResult.previousValidParameters);
    return {
      ok: false,
      validParameters: singleResult.previousValidParameters,
      draftInputs: nextDraftInputs,
      fieldErrors: draftCheck.ok ? singleResult.fieldErrors : draftCheck.fieldErrors,
    };
  }

  sceneHandle?.updateParams(singleResult.value);
  const draftCheck = validateSceneParameters(groups, nextDraftInputs, singleResult.value);
  return {
    ok: true,
    validParameters: singleResult.value,
    draftInputs: nextDraftInputs,
    fieldErrors: draftCheck.ok ? {} : draftCheck.fieldErrors,
  };
}

// Điều phối Save/Publish: khách guest lưu tạm transientDraft và rẽ sang /login; thành viên tạo draft -> PATCH poster R2.
export async function publishStudioSceneFlow(
  input: PublishStudioSceneInput,
  apiPort: StudioApiPort,
  sceneHandle: MountedStudioScene | null,
): Promise<PublishStudioSceneResult> {
  if (!input.activePreset) {
    return { ok: false, errorMessage: 'No active scene preset is loaded.' };
  }
  const titleCheck = validateDraftTitle(input.title);
  if (!titleCheck.ok) {
    return { ok: false, errorMessage: titleCheck.error, titleError: titleCheck.error };
  }
  if (Object.keys(input.fieldErrors).length > 0) {
    return { ok: false, errorMessage: 'Please resolve invalid parameter values before publishing.' };
  }

  const validParams: SceneParameterValueMap = { ...input.validParameters };
  const transientDraft: TransientDraftCapture = {
    presetId: input.activePreset.id,
    presetSlug: input.activePreset.slug,
    presetName: input.activePreset.name,
    presetTier: input.activePreset.tier,
    schemaVersion: input.activePreset.schemaVersion,
    title: titleCheck.value,
    parameters: validParams,
  };

  if (!input.sessionUser) {
    return { ok: false, requiresAuth: true, transientDraft };
  }
  if (!sceneHandle) {
    return { ok: false, errorMessage: '3D viewport is not ready to capture a ScenePoster.' };
  }

  try {
    const posterBlob = await sceneHandle.capturePosterBlob();
    let targetSceneId = input.sceneId;
    if (!targetSceneId) {
      const draft = await apiPort.createDraftScene({
        presetId: input.activePreset.id,
        title: titleCheck.value,
        parameters: validParams,
      });
      targetSceneId = draft.id;
    }

    const published = await apiPort.publishSceneWithPoster({
      sceneId: targetSceneId,
      title: titleCheck.value,
      parameters: validParams,
      posterBlob,
    });
    return { ok: true, scene: published, sessionUser: input.sessionUser };
  } catch (error: unknown) {
    if (error instanceof StudioApiError && error.status === 401) {
      return { ok: false, requiresAuth: true, transientDraft };
    }
    return { ok: false, errorMessage: formatStudioError(error, 'Unable to publish scene.') };
  }
}
