import type { SceneParameterValueMap } from '@vibestage/contracts';
import type * as SceneEngineNamespace from '@vibestage/scene-engine';
import type {
  MountedStudioScene,
  MountStudioSceneOptions,
  StudioScenePort,
} from '../application/ports/studioScenePort.js';

const POSTER_TARGET_WIDTH = 1080;
const POSTER_TARGET_HEIGHT = 1350;

type SceneEngineModule = typeof SceneEngineNamespace;

interface SharedSceneEngineRuntime {
  readonly engine: SceneEngineModule;
  readonly contextManager: SceneEngineModule['createWebGLContextManager'] extends () => infer T ? T : never;
}

let sharedRuntimePromise: Promise<SharedSceneEngineRuntime> | null = null;

function loadSharedRuntime(): Promise<SharedSceneEngineRuntime> {
  if (!sharedRuntimePromise) {
    sharedRuntimePromise = import('@vibestage/scene-engine')
      .then((engine) => ({
        engine,
        contextManager: engine.createWebGLContextManager(),
      }))
      .catch((error: unknown) => {
        sharedRuntimePromise = null;
        throw error;
      });
  }
  return sharedRuntimePromise;
}

// Adapter nạp động @vibestage/scene-engine một lần và dùng chung 1 WebGLContextManager (NFR-2 / TR-1).
export function createThreeStudioSceneAdapter(): StudioScenePort {
  return {
    async mount(container: HTMLElement, options: MountStudioSceneOptions): Promise<MountedStudioScene> {
      const { engine, contextManager } = await loadSharedRuntime();
      const lease = contextManager.acquire({
        presetId: options.presetId,
        mount: ({ renderer }) =>
          engine.mountPresetScene(options.presetId, container, {
            renderer,
            keepRendererAliveOnDispose: true,
            initialParams: options.initialParams,
            reducedMotion: options.reducedMotion,
          }),
      });
      const { controller } = lease;

      return {
        updateParams(params: SceneParameterValueMap) {
          if (!lease.isActive()) return;
          controller.updateParams(params);
        },
        setPointerTilt(nx: number, ny: number) {
          if (!lease.isActive()) return;
          controller.setPointerTilt(nx, ny);
        },
        setReducedMotion(reduced: boolean) {
          if (!lease.isActive()) return;
          controller.setReducedMotion(reduced);
        },
        resize(width: number, height: number) {
          if (!lease.isActive()) return;
          controller.resize(width, height);
        },
        async capturePosterBlob(): Promise<Blob> {
          if (!lease.isActive()) {
            throw new Error('Cannot capture ScenePoster from an inactive scene lease.');
          }
          const blob = await engine.renderHeroPoster(controller, {
            width: POSTER_TARGET_WIDTH,
            height: POSTER_TARGET_HEIGHT,
            mimeType: 'image/webp',
          });
          if (!(blob instanceof Blob) || blob.size === 0) {
            throw new Error('Captured ScenePoster blob is empty.');
          }
          return blob;
        },
        dispose() {
          lease.release();
        },
      };
    },
  };
}
