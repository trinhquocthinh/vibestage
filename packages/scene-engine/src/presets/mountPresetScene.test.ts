import { ScenePresetSchema } from '@vibestage/contracts';
import { describe, expect, it, vi } from 'vitest';
import type {
  Canvas2dContextLike,
  CanvasSurfaceLike,
  SceneContainerLike,
  WebGLRendererLike,
} from '../types/sceneEngineTypes.js';
import { createWebGLContextManager } from '../webgl/webGLContextManager.js';
import { EPIC2_SCENE_PRESETS, mountPresetScene } from './mountPresetScene.js';

function createFakeCanvas(w = 960, h = 792): CanvasSurfaceLike {
  const grad = () => ({ addColorStop: vi.fn() });
  const noop = () => vi.fn();
  const ctx: Canvas2dContextLike = {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    font: '',
    textBaseline: 'alphabetic',
    createLinearGradient: vi.fn(grad),
    createRadialGradient: vi.fn(grad),
    fillRect: noop(),
    beginPath: noop(),
    moveTo: noop(),
    lineTo: noop(),
    arc: noop(),
    stroke: noop(),
    fill: noop(),
    closePath: noop(),
    measureText: vi.fn((t: string) => ({ width: t.length * 16 })),
    fillText: noop(),
    drawImage: noop(),
  };
  return { width: w, height: h, getContext: vi.fn(() => ctx), remove: noop() };
}

function createMockRenderer(): WebGLRendererLike {
  const domElement = createFakeCanvas();
  let pixelRatio = 1;
  return {
    domElement,
    setPixelRatio: vi.fn((v: number) => void (pixelRatio = v)),
    getPixelRatio: vi.fn(() => pixelRatio),
    setSize: vi.fn(),
    setAnimationLoop: vi.fn(),
    render: vi.fn(),
    dispose: vi.fn(),
    forceContextLoss: vi.fn(),
  };
}

describe('mountPresetScene', () => {
  it('xuất danh sách EPIC2_SCENE_PRESETS gồm đúng 5 mẫu hợp lệ theo ScenePresetSchema', () => {
    expect(EPIC2_SCENE_PRESETS).toHaveLength(5);
    expect(EPIC2_SCENE_PRESETS.map((p) => p.id)).toEqual([
      'preset_3d_tilt',
      'preset_glitch_type',
      'preset_polaroid_film',
      'preset_cube_showcase',
      'preset_win95_card',
    ]);
    expect(EPIC2_SCENE_PRESETS.map((p) => p.slug)).toEqual([
      '3d-tilt-card',
      'glitch-kinetic-type',
      'polaroid-retro-film',
      '3d-cube-showcase',
      'win95-nostalgia-card',
    ]);
    for (const preset of EPIC2_SCENE_PRESETS) {
      expect(ScenePresetSchema.safeParse(preset).success).toBe(true);
    }
  });

  it('điều phối mountPresetScene chính xác theo cả id lẫn slug cho đủ 5 mẫu', () => {
    const container: SceneContainerLike = { clientWidth: 800, clientHeight: 600, appendChild: vi.fn() };
    for (const preset of EPIC2_SCENE_PRESETS) {
      for (const identifier of [preset.id, preset.slug]) {
        const renderer = createMockRenderer();
        const controller = mountPresetScene(identifier, container, {
          renderer,
          keepRendererAliveOnDispose: true,
          createCanvas: () => createFakeCanvas(),
        });
        expect(controller.presetId).toBe(preset.id);
        expect(controller.slug).toBe(preset.slug);
        controller.dispose();
      }
    }
  });

  it('ném RangeError khi truyền presetId hoặc slug không tồn tại', () => {
    const container: SceneContainerLike = { clientWidth: 800, clientHeight: 600, appendChild: vi.fn() };
    expect(() =>
      mountPresetScene('preset_nonexistent', container, {
        renderer: createMockRenderer(),
        createCanvas: () => createFakeCanvas(),
      }),
    ).toThrow(RangeError);
  });

  it('điều phối mountPresetScene chính xác cho Preset #6 Variable Kinetic Font (E3-S3-T1)', () => {
    const container: SceneContainerLike = { clientWidth: 800, clientHeight: 600, appendChild: vi.fn() };
    for (const identifier of ['preset_variable_font', 'variable-kinetic-font']) {
      const controller = mountPresetScene(identifier, container, {
        renderer: createMockRenderer(),
        keepRendererAliveOnDispose: true,
        createCanvas: () => createFakeCanvas(),
      });
      expect(controller.presetId).toBe('preset_variable_font');
      expect(controller.slug).toBe('variable-kinetic-font');
      expect(controller.schemaVersion).toBe(1);
      controller.dispose();
    }

    const renderer = createMockRenderer();
    const manager = createWebGLContextManager({ createRenderer: () => renderer });
    const l1 = manager.acquire({
      presetId: 'preset_3d_tilt',
      mount: ({ renderer: r }) =>
        mountPresetScene('preset_3d_tilt', container, {
          renderer: r,
          keepRendererAliveOnDispose: true,
          createCanvas: () => createFakeCanvas(),
        }),
    });
    const l2 = manager.acquire({
      presetId: 'preset_variable_font',
      mount: ({ renderer: r }) =>
        mountPresetScene('preset_variable_font', container, {
          renderer: r,
          keepRendererAliveOnDispose: true,
          createCanvas: () => createFakeCanvas(),
        }),
    });
    expect([l1.isActive(), l2.isActive(), manager.getMetrics().activeContextCount]).toEqual([false, true, 1]);
    manager.dispose();
  });

  it('điều phối mountPresetScene chính xác cho Preset #7 Conway Generative Background (E3-S3-T2)', () => {
    const container: SceneContainerLike = { clientWidth: 800, clientHeight: 600, appendChild: vi.fn() };
    for (const identifier of ['preset_conway_life', 'conway-generative-life']) {
      const controller = mountPresetScene(identifier, container, {
        renderer: createMockRenderer(),
        keepRendererAliveOnDispose: true,
        createCanvas: () => createFakeCanvas(),
      });
      expect(controller.presetId).toBe('preset_conway_life');
      expect(controller.slug).toBe('conway-generative-life');
      expect(controller.schemaVersion).toBe(1);
      controller.dispose();
    }

    const renderer = createMockRenderer();
    const manager = createWebGLContextManager({ createRenderer: () => renderer });
    const l1 = manager.acquire({
      presetId: 'preset_variable_font',
      mount: ({ renderer: r }) =>
        mountPresetScene('preset_variable_font', container, {
          renderer: r,
          keepRendererAliveOnDispose: true,
          createCanvas: () => createFakeCanvas(),
        }),
    });
    const l2 = manager.acquire({
      presetId: 'preset_conway_life',
      mount: ({ renderer: r }) =>
        mountPresetScene('preset_conway_life', container, {
          renderer: r,
          keepRendererAliveOnDispose: true,
          createCanvas: () => createFakeCanvas(),
        }),
    });
    expect([l1.isActive(), l2.isActive(), manager.getMetrics().activeContextCount]).toEqual([false, true, 1]);
    manager.dispose();
  });

  it('điều phối mountPresetScene chính xác cho Preset #8 3D Profile Flip Card (E3-S3-T3)', () => {
    const container: SceneContainerLike = { clientWidth: 800, clientHeight: 600, appendChild: vi.fn() };
    for (const identifier of ['preset_flip_card', '3d-profile-flip-card']) {
      const controller = mountPresetScene(identifier, container, {
        renderer: createMockRenderer(),
        keepRendererAliveOnDispose: true,
        createCanvas: () => createFakeCanvas(),
      });
      expect(controller.presetId).toBe('preset_flip_card');
      expect(controller.slug).toBe('3d-profile-flip-card');
      expect(controller.schemaVersion).toBe(1);
      controller.dispose();
    }
  });
});
