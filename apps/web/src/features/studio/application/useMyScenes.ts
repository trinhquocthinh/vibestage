import type { MyStageProfileSceneItem } from '@vibestage/contracts';
import { useCallback, useMemo, useRef, useState } from 'react';
import { formatStudioError } from './orchestrateStudioActions.js';
import { StudioApiError, type StudioApiPort } from './ports/studioApiPort.js';

const BUILDER_LOGIN_REDIRECT = '/login?next=%2Fbuilder' as const;

type UnpublishMySceneOutcome =
  | { readonly ok: true; readonly sceneId: string }
  | {
      readonly ok: false;
      readonly redirectPath?: typeof BUILDER_LOGIN_REDIRECT;
      readonly errorMessage?: string;
    };

interface StatusOverrideSnapshot {
  readonly base: readonly MyStageProfileSceneItem[];
  readonly byId: Readonly<Record<string, MyStageProfileSceneItem['status']>>;
}

// Hàm thuần thực thi PATCH { targetStatus: 'draft' } và ánh xạ lỗi 401/ERR_* cho danh sách cảnh cá nhân (SPEC-006, TC-019).
async function unpublishMyScene(
  apiPort: StudioApiPort,
  sceneId: string,
): Promise<
  | { readonly ok: true; readonly sceneId: string; readonly nextStatus: MyStageProfileSceneItem['status'] }
  | {
      readonly ok: false;
      readonly redirectPath?: typeof BUILDER_LOGIN_REDIRECT;
      readonly errorMessage?: string;
    }
> {
  try {
    const updated = await apiPort.unpublishScene(sceneId);
    return { ok: true, sceneId: updated.id, nextStatus: updated.status };
  } catch (error: unknown) {
    if (error instanceof StudioApiError && (error.status === 401 || error.code === 'ERR_UNAUTHORIZED')) {
      return { ok: false, redirectPath: BUILDER_LOGIN_REDIRECT };
    }
    return { ok: false, errorMessage: formatStudioError(error, 'Unable to revert scene to draft.') };
  }
}

// Quản lý trạng thái danh sách Scene cá nhân và thao tác thu hồi published -> draft trên /builder.
export function useMyScenes(initialScenes: readonly MyStageProfileSceneItem[], apiPort: StudioApiPort) {
  const [statusOverrides, setStatusOverrides] = useState<StatusOverrideSnapshot>(() => ({
    base: initialScenes,
    byId: {},
  }));
  const [pendingSceneId, setPendingSceneId] = useState<string | null>(null);
  const [sceneActionError, setSceneActionError] = useState<string | null>(null);
  const pendingRef = useRef<string | null>(null);

  const scenes = useMemo(() => {
    if (statusOverrides.base !== initialScenes) return initialScenes;
    return initialScenes.map((scene) => {
      const overridden = statusOverrides.byId[scene.sceneId];
      return overridden ? { ...scene, status: overridden } : scene;
    });
  }, [initialScenes, statusOverrides]);

  const unpublishScene = useCallback(
    async (sceneId: string): Promise<UnpublishMySceneOutcome> => {
      if (pendingRef.current !== null) return { ok: false };
      const baseAtStart = initialScenes;
      pendingRef.current = sceneId;
      setPendingSceneId(sceneId);
      setSceneActionError(null);
      try {
        const result = await unpublishMyScene(apiPort, sceneId);
        if (result.ok) {
          setStatusOverrides((prev) => ({
            base: baseAtStart,
            byId:
              prev.base === baseAtStart
                ? { ...prev.byId, [sceneId]: result.nextStatus }
                : { [sceneId]: result.nextStatus },
          }));
          return { ok: true, sceneId: result.sceneId };
        }
        if (result.errorMessage) setSceneActionError(result.errorMessage);
        return result;
      } finally {
        pendingRef.current = null;
        setPendingSceneId(null);
      }
    },
    [apiPort, initialScenes],
  );

  return { scenes, pendingSceneId, sceneActionError, unpublishScene };
}
