import type * as SceneEngineNamespace from '@vibestage/scene-engine';
import { isWebGLSupported } from '@web/shared/browser/browserEnvironment.js';
import type {
  MountPublicStageTileInput,
  PublicStageWebGLHandle,
  PublicStageWebGLPort,
} from '../application/ports/publicStagePort.js';

type SceneEngineModule = typeof SceneEngineNamespace;

interface StageWebglRuntime {
  readonly engine: SceneEngineModule;
  readonly contextManager: ReturnType<SceneEngineModule['createWebGLContextManager']>;
}

let runtimePromise: Promise<StageWebglRuntime> | null = null;
let resolvedRuntime: StageWebglRuntime | null = null;

function loadStageWebglRuntime(): Promise<StageWebglRuntime> {
  if (!runtimePromise) {
    runtimePromise = import('@vibestage/scene-engine')
      .then((engine) => {
        const runtime: StageWebglRuntime = {
          engine,
          contextManager: engine.createWebGLContextManager(),
        };
        resolvedRuntime = runtime;
        return runtime;
      })
      .catch((error: unknown) => {
        runtimePromise = null;
        throw error;
      });
  }
  return runtimePromise;
}

function acquireTileHandle(
  runtime: StageWebglRuntime,
  input: MountPublicStageTileInput,
): PublicStageWebGLHandle {
  const { engine, contextManager } = runtime;
  const lease = contextManager.acquire({
    presetId: input.block.presetId,
    posterFallbackUrl: input.block.posterUrl,
    onEvicted: () => input.onEvicted(),
    onContextLost: () => input.onContextLost(),
    mount: ({ renderer }) =>
      engine.mountPresetScene(input.block.presetId, input.container, {
        renderer,
        keepRendererAliveOnDispose: true,
        initialParams: input.block.parameters,
        reducedMotion: false,
      }),
  });
  const tiltController = engine.createTiltController({
    reducedMotion: false,
    onTiltChange: (nx, ny) => {
      if (lease.isActive()) lease.controller.setPointerTilt(nx, ny);
    },
  });
  return {
    updatePointer(nx: number, ny: number) {
      if (lease.isActive()) tiltController.setPointerNormalized(nx, ny);
    },
    resize(width: number, height: number) {
      if (lease.isActive()) lease.controller.resize(width, height);
    },
    release() {
      tiltController.dispose();
      lease.release();
    },
  };
}

// Adapter nạp động @vibestage/scene-engine với Single WebGL Pool (<= 1 context) cho màn S5 (BR-030, TC-024, TC-025).
export function createStageWebglTileAdapter(options?: {
  readonly loadRuntime?: () => Promise<StageWebglRuntime>;
}): PublicStageWebGLPort {
  const loadRuntime = options?.loadRuntime ?? loadStageWebglRuntime;
  let disposeEpoch = 0;
  let activeRuntime: StageWebglRuntime | null = null;
  let webglDisabled = false;

  return {
    async mountTile(input: MountPublicStageTileInput): Promise<PublicStageWebGLHandle | null> {
      if (webglDisabled || !isWebGLSupported()) {
        webglDisabled = true;
        input.onContextLost();
        return null;
      }
      const epoch = disposeEpoch;
      try {
        const runtime = await loadRuntime();
        activeRuntime = runtime;
        if (input.isCancelled?.() || epoch !== disposeEpoch || !input.container.isConnected) {
          return null;
        }
        return acquireTileHandle(runtime, input);
      } catch {
        if (input.isCancelled?.() || epoch !== disposeEpoch || !input.container.isConnected) {
          return null;
        }
        const activeCount = activeRuntime?.contextManager.getMetrics().activeContextCount ?? 0;
        if (activeCount === 0) {
          webglDisabled = true;
        }
        input.onContextLost();
        return null;
      }
    },

    disposeAll(): void {
      disposeEpoch += 1;
      (activeRuntime ?? resolvedRuntime)?.contextManager.dispose();
    },

    isUnavailable(): boolean {
      return webglDisabled || !isWebGLSupported();
    },
  };
}
