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
  loadInitialStudioCatalog,
  publishStudioSceneFlow,
  selectStudioPreset,
  toPublishedSnapshot,
  validateAndSyncParameterEdit,
} from './orchestrateStudioActions.js';
import type { StudioApiPort } from './ports/studioApiPort.js';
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

function buildRestoreContext() {
  return {
    handoff: consumeBrowserStudioHandoff(),
    transientDraft: readBrowserTransientDraft(),
    onConsumeTransientDraft: () => clearBrowserTransientDraft(),
  };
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

export function useStudioEditor(
  apiPort: StudioApiPort,
  preferredPresetRef?: string | null,
  initialState?: StudioEditorState,
) {
  const [state, setState] = useState<StudioEditorState>(() => initialState ?? createInitialStudioState());
  const [reloadTick, setReloadTick] = useState(0);
  const sceneRef = useRef<MountedStudioScene | null>(null);
  const stateRef = useRef(state);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    if (initialState && reloadTick === 0) return undefined;
    let active = true;
    void loadInitialStudioCatalog(apiPort, preferredPresetRef, buildRestoreContext()).then((next) => {
      if (active) setState(next);
    });
    return () => {
      active = false;
    };
  }, [apiPort, initialState, preferredPresetRef, reloadTick]);

  const attachSceneHandle = useCallback((handle: MountedStudioScene | null) => {
    sceneRef.current = handle;
  }, []);
  const getSceneHandle = useCallback(() => sceneRef.current, []);
  const onTitleChange = useCallback((next: string) => setState((prev) => applyTitleChange(prev, next)), []);
  const onParameterChange = useCallback((key: string, value: StudioParamValue) => {
    setState((prev) => applyParameterUpdate(prev, key, value, sceneRef.current));
  }, []);
  const onPublish = useCallback(() => {
    const cur = stateRef.current;
    if (cur.isPublishing) return;
    setState(applyPublishStart);
    void publishStudioSceneFlow(cur, apiPort, sceneRef.current).then((res) =>
      handlePublishResult(res, setState),
    );
  }, [apiPort]);
  const onSelectPreset = useCallback((id: string) => setState((p) => selectStudioPreset(p, id)), []);
  const onRetry = useCallback(() => {
    setState(createInitialStudioState());
    setReloadTick((n) => n + 1);
  }, []);

  return {
    state,
    attachSceneHandle,
    getSceneHandle,
    onTitleChange,
    onParameterChange,
    onPublish,
    onRetry,
    onSelectPreset,
  };
}
