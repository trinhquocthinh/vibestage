import type { SceneParameterValueMap } from '@vibestage/contracts';
import type * as SceneEngineNamespace from '@vibestage/scene-engine';
import type {
  MountedStudioScene,
  MountStudioSceneOptions,
  RenderedStudioSocialSlide,
  RenderStudioSocialSlideInput,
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

type ActiveSceneLease = SceneEngineNamespace.WebGLLease<SceneEngineNamespace.AnyPresetSceneController>;

async function captureLeasePoster(engine: SceneEngineModule, lease: ActiveSceneLease): Promise<Blob> {
  if (!lease.isActive()) {
    throw new Error('Cannot capture ScenePoster from an inactive scene lease.');
  }
  const blob = await engine.renderHeroPoster(lease.controller, {
    width: POSTER_TARGET_WIDTH,
    height: POSTER_TARGET_HEIGHT,
    mimeType: 'image/webp',
  });
  if (!(blob instanceof Blob) || blob.size === 0) {
    throw new Error('Captured ScenePoster blob is empty.');
  }
  return blob;
}

async function renderLeaseSocialSlide(
  engine: SceneEngineModule,
  lease: ActiveSceneLease,
  input: RenderStudioSocialSlideInput,
): Promise<RenderedStudioSocialSlide> {
  if (!lease.isActive()) {
    throw new Error('Cannot render SocialSlide from an inactive scene lease.');
  }
  const result = await engine.renderSocialSlide<unknown>({
    controller: lease.controller as SceneEngineNamespace.SocialSlideController<unknown>,
    aspectRatio: input.aspectRatio,
    scale: input.scale,
    width: input.width,
    height: input.height,
    baseParameters: input.slideParameters,
    ...(input.body !== undefined ? { slideOverrides: { body: input.body } } : {}),
    signature: {
      mode: input.signature.mode,
      ...(input.signature.customHandle !== null ? { customHandle: input.signature.customHandle } : {}),
    },
    ...(input.mimeType !== undefined ? { mimeType: input.mimeType } : {}),
  });
  if (!(result.blob instanceof Blob) || result.blob.size === 0) {
    throw new Error('Rendered SocialSlide blob is empty.');
  }
  return {
    blob: result.blob,
    width: result.width,
    height: result.height,
    mimeType: result.mimeType,
  };
}

function createMountedSceneHandle(
  engine: SceneEngineModule,
  lease: ActiveSceneLease,
  initialReducedMotion: boolean,
): MountedStudioScene {
  const { controller } = lease;
  const tiltController = engine.createTiltController({
    reducedMotion: initialReducedMotion,
    onTiltChange: (nx, ny) => {
      if (lease.isActive()) controller.setPointerTilt(nx, ny);
    },
  });

  return {
    updateParams(params: SceneParameterValueMap) {
      if (lease.isActive()) controller.updateParams(params);
    },
    setPointerTilt(nx: number, ny: number) {
      if (lease.isActive()) tiltController.setPointerNormalized(nx, ny);
    },
    async setTiltSensorEnabled(enabled: boolean): Promise<boolean> {
      if (!lease.isActive()) return false;
      if (enabled) {
        const result = await tiltController.enableDeviceTilt();
        return result.activeInputMode === engine.SCENE_INPUT_MODE.TILT;
      }
      tiltController.disableDeviceTilt();
      return false;
    },
    setReducedMotion(reduced: boolean) {
      if (!lease.isActive()) return;
      tiltController.setReducedMotion(reduced);
      controller.setReducedMotion(reduced);
    },
    resize(width: number, height: number) {
      if (lease.isActive()) controller.resize(width, height);
    },
    capturePosterBlob: () => captureLeasePoster(engine, lease),
    renderSocialSlide: (input: RenderStudioSocialSlideInput) => renderLeaseSocialSlide(engine, lease, input),
    dispose() {
      tiltController.dispose();
      lease.release();
    },
  };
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
      return createMountedSceneHandle(engine, lease, options.reducedMotion);
    },
  };
}
