import { createGlitchTypeScene } from '../glitch-type/createGlitchTypeScene.ts';
import { createPolaroidScene } from '../polaroid/createPolaroidScene.ts';
import type { PresetId, PrototypeSceneController } from '../shared/sceneTypes.ts';
import { createTiltCardScene } from '../tilt-card/createTiltCardScene.ts';

export type AnyPrototypeController = PrototypeSceneController<Record<string, string | number>>;

export interface PresetCatalogEntry {
  readonly id: PresetId;
  readonly label: string;
  readonly posterUrl: string;
  readonly exportUrl: string;
}

export const PRESET_CATALOG: readonly PresetCatalogEntry[] = [
  {
    id: 'tilt-card',
    label: '3D Tilt Card',
    posterUrl: '/posters/tilt-card.webp',
    exportUrl: '/exports/tilt-card-4x5.png',
  },
  {
    id: 'glitch-type',
    label: 'Glitch Type',
    posterUrl: '/posters/glitch-type.webp',
    exportUrl: '/exports/glitch-type-4x5.png',
  },
  {
    id: 'polaroid',
    label: 'Polaroid Film',
    posterUrl: '/posters/polaroid.webp',
    exportUrl: '/exports/polaroid-4x5.png',
  },
];

// Quản lý Single Shared WebGL Pool: luôn đảm bảo tối đa 1 WebGL context hoạt động (NFR-2, TR-1).
export class SharedPrototypePool {
  private active: AnyPrototypeController | null = null;
  private contextLost = false;
  private readonly mountEl: HTMLElement;
  private readonly onFallback: (reason: string) => void;

  constructor(mountEl: HTMLElement, onFallback: (reason: string) => void) {
    this.mountEl = mountEl;
    this.onFallback = onFallback;
  }

  mount(presetId: PresetId, reducedMotion: boolean): AnyPrototypeController | null {
    this.disposeActive();
    if (reducedMotion || this.contextLost) {
      return null;
    }

    try {
      const controller = instantiateController(presetId, this.mountEl);
      controller.setReducedMotion(reducedMotion);
      this.active = controller;
      const canvas = this.mountEl.querySelector('canvas');
      canvas?.addEventListener('webglcontextlost', (event) => {
        if (this.active !== controller) return;
        event.preventDefault();
        this.contextLost = true;
        this.disposeActive();
        this.onFallback('WebGL context lost — showing static ScenePoster.');
      });
      return controller;
    } catch {
      this.contextLost = true;
      this.onFallback('WebGL unavailable — showing static ScenePoster.');
      return null;
    }
  }

  getActive(): AnyPrototypeController | null {
    return this.active;
  }

  disposeActive(): void {
    const prev = this.active;
    if (!prev) return;
    this.active = null;
    prev.dispose();
  }
}

function instantiateController(presetId: PresetId, mountEl: HTMLElement): AnyPrototypeController {
  if (presetId === 'tilt-card') {
    return createTiltCardScene(mountEl) as unknown as AnyPrototypeController;
  }
  if (presetId === 'glitch-type') {
    return createGlitchTypeScene(mountEl) as unknown as AnyPrototypeController;
  }
  return createPolaroidScene(mountEl) as unknown as AnyPrototypeController;
}
