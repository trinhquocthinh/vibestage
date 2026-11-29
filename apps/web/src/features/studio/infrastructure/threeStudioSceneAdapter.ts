import type { SceneParameterValueMap } from '@vibestage/contracts';
import type {
  MountedStudioScene,
  MountStudioSceneOptions,
  StudioScenePort,
} from '../application/ports/studioScenePort.js';

const POSTER_TARGET_WIDTH = 1080;
const POSTER_TARGET_HEIGHT = 1350;

// Adapter nạp động @vibestage/scene-engine để tách chunk Three.js khỏi bundle chính.
export function createThreeStudioSceneAdapter(): StudioScenePort {
  return {
    async mount(container: HTMLElement, options: MountStudioSceneOptions): Promise<MountedStudioScene> {
      const engine = await import('@vibestage/scene-engine');
      const controller = engine.createTiltCardScene(container, {
        initialParams: options.initialParams,
        reducedMotion: options.reducedMotion,
      });

      return {
        updateParams(params: SceneParameterValueMap) {
          controller.updateParams(params);
        },
        setPointerTilt(nx: number, ny: number) {
          controller.setPointerTilt(nx, ny);
        },
        setReducedMotion(reduced: boolean) {
          controller.setReducedMotion(reduced);
        },
        resize(width: number, height: number) {
          controller.resize(width, height);
        },
        async capturePosterBlob(): Promise<Blob> {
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
          controller.dispose();
        },
      };
    },
  };
}
