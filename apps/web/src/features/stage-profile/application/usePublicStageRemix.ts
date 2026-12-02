import { ERROR_CODE, type PublicStageBlockDto, type PublicStageViewDto } from '@vibestage/contracts/public';
import { navigateToAppRoute } from '@web/shared/routing/appRoute.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  claimRemixResumeOnce,
  consumeRemixResumeIntent,
  extractPendingRemixSceneId,
  releaseRemixResumeClaim,
  remixPublicStageScene,
  saveRemixResumeIntent,
  trackRemixStageEvent,
} from './orchestratePublicStage.js';
import type { PublicStageApiPort } from './ports/publicStagePort.js';

type RemixTriggerMode = 'click' | 'resume';

function clearErrorForScene(
  prev: Readonly<Record<string, string>>,
  sceneId: string,
): Readonly<Record<string, string>> {
  if (!(sceneId in prev)) return prev;
  const next = { ...prev };
  delete next[sceneId];
  return next;
}

function claimAuthorizedResumeBlock(profile: PublicStageViewDto, search: string): PublicStageBlockDto | null {
  const pendingId = extractPendingRemixSceneId(search);
  if (!pendingId) return null;
  if (typeof window !== 'undefined') {
    window.history.replaceState(null, '', `/stages/${encodeURIComponent(profile.handle)}`);
  }
  if (!claimRemixResumeOnce(profile.handle, pendingId)) return null;
  const block = profile.blocks.find((b) => b.sceneId === pendingId && b.allowRemix);
  if (!block || !consumeRemixResumeIntent(profile.handle, pendingId)) {
    releaseRemixResumeClaim(profile.handle, pendingId);
    return null;
  }
  return block;
}

// Hook điều phối nút Remix & tự tiếp tục ?remix=<sceneId> có xác thực sessionStorage intent chống confused-deputy (SPEC-009, TC-059).
export function usePublicStageRemix(profile: PublicStageViewDto, search: string, port: PublicStageApiPort) {
  const [remixingSceneId, setRemixingSceneId] = useState<string | null>(null);
  const [remixErrors, setRemixErrors] = useState<Readonly<Record<string, string>>>({});
  const busyRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const runRemix = useCallback(
    async (sceneId: string, presetId: string | undefined, mode: RemixTriggerMode) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setRemixingSceneId(sceneId);
      setRemixErrors((prev) => clearErrorForScene(prev, sceneId));
      if (mode === 'click') trackRemixStageEvent('clicked', presetId);

      const res = await remixPublicStageScene({ handle: profile.handle, sceneId, port });
      if (!mountedRef.current) return;
      if (res.status === 'navigate') {
        if (res.completed) trackRemixStageEvent('completed', presetId);
        navigateToAppRoute(res.targetPath);
        return;
      }
      if (res.status === 'redirect_login' && mode === 'click') {
        saveRemixResumeIntent(profile.handle, sceneId);
        navigateToAppRoute(res.targetPath);
        return;
      }
      releaseRemixResumeClaim(profile.handle, sceneId);
      busyRef.current = false;
      setRemixingSceneId(null);
      const errMsg =
        res.status === 'redirect_login'
          ? `${ERROR_CODE.ERR_UNAUTHORIZED} — Please sign in again to remix this scene.`
          : `${res.code} — ${res.message}`;
      setRemixErrors((prev) => ({ ...prev, [sceneId]: errMsg }));
    },
    [port, profile.handle],
  );

  useEffect(() => {
    const block = claimAuthorizedResumeBlock(profile, search);
    if (!block) return;
    void Promise.resolve().then(() => {
      if (mountedRef.current) void runRemix(block.sceneId, block.presetId, 'resume');
    });
  }, [profile, runRemix, search]);

  const handleRemixBlock = useCallback(
    (block: PublicStageBlockDto) => void runRemix(block.sceneId, block.presetId, 'click'),
    [runRemix],
  );

  return { remixingSceneId, remixErrors, handleRemixBlock };
}
