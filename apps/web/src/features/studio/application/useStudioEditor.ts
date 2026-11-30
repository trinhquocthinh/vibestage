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

export function useStudioEditor(apiPort: StudioApiPort) {
  const [state, setState] = useState<StudioEditorState>(createInitialStudioState);
  const [reloadTick, setReloadTick] = useState(0);
  const sceneRef = useRef<MountedStudioScene | null>(null);
  const stateRef = useRef(state);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    let active = true;
    void loadInitialStudioCatalog(apiPort).then((next) => {
      if (active) setState(next);
    });
    return () => {
      active = false;
    };
  }, [apiPort, reloadTick]);

  const attachSceneHandle = useCallback((handle: MountedStudioScene | null) => {
    sceneRef.current = handle;
  }, []);
  const onTitleChange = useCallback((next: string) => setState((prev) => applyTitleChange(prev, next)), []);
  const onParameterChange = useCallback((key: string, value: StudioParamValue) => {
    setState((prev) => {
      if (!prev.activePreset) return prev;
      const res = validateAndSyncParameterEdit(
        prev.activePreset,
        prev.validParameters,
        prev.draftInputs,
        key,
        value,
        sceneRef.current,
      );
      return applyParamChange(prev, key, value, res.validParameters, res.fieldErrors);
    });
  }, []);
  const onPublish = useCallback(() => {
    const cur = stateRef.current;
    if (cur.isPublishing) return;
    setState(applyPublishStart);
    void publishStudioSceneFlow(cur, apiPort, sceneRef.current).then((res) => {
      setState((p) =>
        res.ok
          ? applyPublishSuccess(p, toPublishedSnapshot(res.scene), res.sessionUser)
          : applyPublishFailure(p, res.errorMessage, res.titleError),
      );
    });
  }, [apiPort]);
  const onSelectPreset = useCallback((presetId: string) => {
    setState((prev) => selectStudioPreset(prev, presetId));
  }, []);
  const onRetry = useCallback(() => {
    setState(createInitialStudioState());
    setReloadTick((n) => n + 1);
  }, []);

  return { state, attachSceneHandle, onTitleChange, onParameterChange, onPublish, onRetry, onSelectPreset };
}
