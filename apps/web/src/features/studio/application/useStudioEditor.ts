import type { SceneDto } from '@vibestage/contracts';
import {
  clearBrowserTransientDraft,
  consumeBrowserStudioHandoff,
  readBrowserTransientDraft,
  writeBrowserTransientDraft,
} from '@web/shared/auth/browserDraftStorage.js';
import { navigateToAppRoute } from '@web/shared/routing/appRoute.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  applyParamChange,
  applyPublishFailure,
  applyPublishStart,
  applyPublishSuccess,
  applyTitleChange,
  createInitialStudioState,
  type StudioEditorState,
  type StudioParamValue,
} from '../domain/studioState.js';
import {
  formatStudioError,
  loadInitialStudioCatalog,
  publishStudioSceneFlow,
  selectStudioPreset,
  toPublishedSnapshot,
  validateAndSyncParameterEdit,
} from './orchestrateStudioActions.js';
import { StudioApiError, type StudioApiPort } from './ports/studioApiPort.js';
import type { MountedStudioScene } from './ports/studioScenePort.js';

function applyParameterUpdate(
  prev: StudioEditorState,
  key: string,
  value: StudioParamValue,
  handle: MountedStudioScene | null,
): StudioEditorState {
  if (!prev.activePreset) return prev;
  const res = validateAndSyncParameterEdit(
    prev.activePreset,
    prev.validParameters,
    prev.draftInputs,
    key,
    value,
    handle,
  );
  return applyParamChange(prev, key, value, res.validParameters, res.fieldErrors);
}

function isUnauthorizedError(error: unknown): boolean {
  return error instanceof StudioApiError && (error.status === 401 || error.code === 'ERR_UNAUTHORIZED');
}
function buildSceneLoginRedirect(sceneId: string): string {
  return `/login?next=${encodeURIComponent(`/scenes/${encodeURIComponent(sceneId)}`)}`;
}
function hydrateOwnedScene(base: StudioEditorState, scene: SceneDto): StudioEditorState {
  if (!base.presets.some((preset) => preset.id === scene.presetId)) {
    return {
      ...base,
      sceneId: null,
      publishedScene: null,
      publishError: 'ERR_PRESET_DEPRECATED: Preset is no longer available in the active catalog.',
    };
  }
  const selected = selectStudioPreset(base, scene.presetId);
  const nextParams = { ...selected.validParameters, ...scene.parameters };
  return {
    ...selected,
    sceneId: scene.id,
    title: scene.title,
    titleError: null,
    validParameters: nextParams,
    draftInputs: nextParams,
    fieldErrors: {},
    publishError: null,
    handoffNotice: null,
    publishedScene: toPublishedSnapshot(scene),
  };
}
async function loadCatalogAndOptionalScene(
  apiPort: StudioApiPort,
  preferredPresetRef: string | null | undefined,
  sceneId: string | null | undefined,
): Promise<{ readonly nextState?: StudioEditorState; readonly redirectPath?: string }> {
  const restore = sceneId
    ? undefined
    : {
        handoff: consumeBrowserStudioHandoff(),
        transientDraft: readBrowserTransientDraft(),
        onConsumeTransientDraft: () => clearBrowserTransientDraft(),
      };
  const next = await loadInitialStudioCatalog(apiPort, preferredPresetRef, restore);
  if (!sceneId || next.status !== 'ready') return { nextState: next };
  try {
    return { nextState: hydrateOwnedScene(next, await apiPort.getSceneById(sceneId)) };
  } catch (error: unknown) {
    if (isUnauthorizedError(error)) return { redirectPath: buildSceneLoginRedirect(sceneId) };
    return { nextState: { ...next, publishError: formatStudioError(error, 'Unable to load scene.') } };
  }
}

function handlePublishResult(
  res: Awaited<ReturnType<typeof publishStudioSceneFlow>>,
  setState: React.Dispatch<React.SetStateAction<StudioEditorState>>,
): void {
  if (res.ok) {
    setState((p) => applyPublishSuccess(p, toPublishedSnapshot(res.scene), res.sessionUser));
    return;
  }
  if (res.requiresAuth) {
    setState((p) => ({ ...p, isPublishing: false, publishError: null }));
    writeBrowserTransientDraft({ ...res.transientDraft, savedAtMs: Date.now() });
    navigateToAppRoute(`/login?next=${encodeURIComponent(`/studio/${res.transientDraft.presetSlug}`)}`);
    return;
  }
  setState((p) => applyPublishFailure(p, res.errorMessage, res.titleError));
}

async function runUnpublishScene(
  apiPort: StudioApiPort,
  targetSceneId: string,
  setState: React.Dispatch<React.SetStateAction<StudioEditorState>>,
  setIsUnpublishing: React.Dispatch<React.SetStateAction<boolean>>,
): Promise<void> {
  try {
    const updated = await apiPort.unpublishScene(targetSceneId);
    setState((prev) => {
      if (prev.sceneId !== targetSceneId) return prev;
      return {
        ...prev,
        sceneId: updated.id,
        publishedScene: toPublishedSnapshot(updated),
        publishError: null,
        handoffNotice: 'Scene reverted to draft and hidden from public Stage profiles & embeds.',
      };
    });
  } catch (error: unknown) {
    if (isUnauthorizedError(error)) {
      navigateToAppRoute(buildSceneLoginRedirect(targetSceneId));
      return;
    }
    setState((prev) =>
      prev.sceneId !== targetSceneId
        ? prev
        : { ...prev, publishError: formatStudioError(error, 'Unable to revert scene to draft.') },
    );
  } finally {
    setIsUnpublishing(false);
  }
}

function useStudioSceneActions(
  apiPort: StudioApiPort,
  stateRef: React.RefObject<StudioEditorState>,
  sceneRef: React.RefObject<MountedStudioScene | null>,
  unpublishingRef: React.RefObject<boolean>,
  setState: React.Dispatch<React.SetStateAction<StudioEditorState>>,
  setIsUnpublishing: React.Dispatch<React.SetStateAction<boolean>>,
) {
  const onPublish = useCallback(() => {
    const cur = stateRef.current;
    if (cur.isPublishing || unpublishingRef.current) return;
    setState(applyPublishStart);
    void publishStudioSceneFlow(cur, apiPort, sceneRef.current).then((res) =>
      handlePublishResult(res, setState),
    );
  }, [apiPort, sceneRef, setState, stateRef, unpublishingRef]);

  const onUnpublishScene = useCallback(() => {
    const cur = stateRef.current;
    const targetId = cur.sceneId ?? cur.publishedScene?.id ?? null;
    if (!targetId || cur.isPublishing || unpublishingRef.current) return;
    setIsUnpublishing(true);
    setState((prev) => ({ ...prev, publishError: null }));
    void runUnpublishScene(apiPort, targetId, setState, setIsUnpublishing);
  }, [apiPort, setIsUnpublishing, setState, stateRef, unpublishingRef]);

  const onTitleChange = useCallback((n: string) => setState((p) => applyTitleChange(p, n)), [setState]);
  const onParameterChange = useCallback(
    (k: string, v: StudioParamValue) => setState((p) => applyParameterUpdate(p, k, v, sceneRef.current)),
    [sceneRef, setState],
  );
  const onSelectPreset = useCallback((id: string) => setState((p) => selectStudioPreset(p, id)), [setState]);

  return { onTitleChange, onParameterChange, onSelectPreset, onPublish, onUnpublishScene };
}

export function useStudioEditor(
  apiPort: StudioApiPort,
  preferredPresetRef?: string | null,
  initialState?: StudioEditorState,
  sceneId?: string | null,
) {
  const [state, setState] = useState<StudioEditorState>(() => initialState ?? createInitialStudioState());
  const [reloadTick, setReloadTick] = useState(0);
  const [isUnpublishing, setIsUnpublishing] = useState(false);
  const sceneRef = useRef<MountedStudioScene | null>(null);
  const stateRef = useRef(state);
  const unpublishingRef = useRef(isUnpublishing);

  useEffect(() => {
    stateRef.current = state;
    unpublishingRef.current = isUnpublishing;
  }, [state, isUnpublishing]);

  useEffect(() => {
    if (initialState && reloadTick === 0) return undefined;
    let active = true;
    void loadCatalogAndOptionalScene(apiPort, preferredPresetRef, sceneId).then((res) => {
      if (!active) return;
      if (res.redirectPath) return navigateToAppRoute(res.redirectPath);
      if (res.nextState) {
        if (res.nextState.status === 'ready') sceneRef.current?.updateParams(res.nextState.validParameters);
        setState(res.nextState);
      }
    });
    return () => {
      active = false;
    };
  }, [apiPort, initialState, preferredPresetRef, sceneId, reloadTick]);

  const actions = useStudioSceneActions(
    apiPort,
    stateRef,
    sceneRef,
    unpublishingRef,
    setState,
    setIsUnpublishing,
  );
  const attachSceneHandle = useCallback((h: MountedStudioScene | null) => {
    sceneRef.current = h;
  }, []);
  const getSceneHandle = useCallback(() => sceneRef.current, []);
  const onRetry = useCallback(() => {
    setState(createInitialStudioState());
    setReloadTick((n) => n + 1);
  }, []);

  return { state, isUnpublishing, attachSceneHandle, getSceneHandle, onRetry, ...actions };
}
