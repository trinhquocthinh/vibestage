import { SOCIAL_ASPECT_RATIO } from '@vibestage/contracts';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { composeSocialSlideCanvas } from '../../canvas2d/renderSocialSlide.js';
import type {
  Canvas2dContextLike,
  CanvasSurfaceLike,
  SceneContainerLike,
  WebGLRendererLike,
} from '../../types/sceneEngineTypes.js';
import { createWebGLContextManager } from '../../webgl/webGLContextManager.js';
import { createGlitchTypeScene } from '../glitchType/createGlitchTypeScene.js';
import { GLITCH_TYPE_PRESET_ID } from '../glitchType/glitchTypePreset.js';
import { createTiltCardScene } from '../tiltCard/createTiltCardScene.js';
import { TILT_CARD_PRESET_ID } from '../tiltCard/tiltCardPreset.js';
import { createPolaroidFilmScene } from './createPolaroidFilmScene.js';
import { paintPolaroidPaperMargin, paintPolaroidPhotoArtwork } from './paintPolaroidFilmSurface.js';
import {
  DEFAULT_POLAROID_FILM_PARAMS,
  POLAROID_FILM_HERO_KEYFRAME,
  POLAROID_FILM_PRESET_ID,
  POLAROID_FILM_SCHEMA_VERSION,
  POLAROID_FILM_SLUG,
} from './polaroidFilmPreset.js';

interface PolaroidCapture {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  groupRotation: [number, number, number];
  uTime: number;
  uGrainAndWarmth: number;
  cameraPosition: [number, number, number];
  cameraAspect: number;
}

function createFakeCanvas(w = 800, h = 800) {
  const fillTextCalls: string[] = [];
  const ctx: Canvas2dContextLike = {
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    font: '',
    textBaseline: 'alphabetic',
    createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    closePath: vi.fn(),
    measureText: vi.fn((t: string) => ({ width: t.length * 16 })),
    fillText: vi.fn((t: string) => {
      fillTextCalls.push(t);
    }),
    drawImage: vi.fn(),
  };
  const remove = vi.fn();
  const canvas: CanvasSurfaceLike = {
    width: w,
    height: h,
    style: { width: '', height: '', display: '' },
    getContext: vi.fn(() => ctx),
    remove,
  };
  return { canvas, ctx, remove, fillTextCalls };
}

function extractPolaroid(scene: THREE.Scene) {
  const group = scene.children.find((c): c is THREE.Group => c instanceof THREE.Group);
  if (!group) throw new Error('Không tìm thấy polaroidGroup.');
  const photoMesh = group.children.find(
    (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.material instanceof THREE.ShaderMaterial,
  );
  if (!photoMesh || !(photoMesh.material instanceof THREE.ShaderMaterial)) {
    throw new Error('Không tìm thấy photoMesh dùng ShaderMaterial.');
  }
  return { group, material: photoMesh.material };
}

function createHarness(initialWidth = 640, initialHeight = 480) {
  const rendererDom = createFakeCanvas();
  let pixelRatio = 1;
  let loopCallback: ((time?: number) => void) | null = null;
  const captures: PolaroidCapture[] = [];
  const renderer: WebGLRendererLike = {
    domElement: rendererDom.canvas,
    setPixelRatio: vi.fn((v: number) => {
      pixelRatio = v;
    }),
    getPixelRatio: vi.fn(() => pixelRatio),
    setSize: vi.fn((w: number, h: number) => {
      rendererDom.canvas.width = Math.round(w * pixelRatio);
      rendererDom.canvas.height = Math.round(h * pixelRatio);
    }),
    setAnimationLoop: vi.fn((cb: ((time?: number) => void) | null) => {
      loopCallback = cb;
    }),
    render: vi.fn((sceneObj: THREE.Object3D, camObj: THREE.Camera) => {
      const scene = sceneObj as THREE.Scene;
      const camera = camObj as THREE.PerspectiveCamera;
      const group = scene.children.find((c): c is THREE.Group => c instanceof THREE.Group);
      if (!group) return;
      const { material } = extractPolaroid(scene);
      captures.push({
        scene,
        camera,
        groupRotation: [group.rotation.x, group.rotation.y, group.rotation.z],
        uTime: material.uniforms.uTime?.value as number,
        uGrainAndWarmth: material.uniforms.uGrainAndWarmth?.value as number,
        cameraPosition: [camera.position.x, camera.position.y, camera.position.z],
        cameraAspect: camera.aspect,
      });
    }),
    dispose: vi.fn(),
    forceContextLoss: vi.fn(),
  };
  const container: SceneContainerLike = {
    clientWidth: initialWidth,
    clientHeight: initialHeight,
    appendChild: vi.fn(),
  };
  return {
    container,
    renderer,
    rendererDom,
    captures,
    createCanvas: () => createFakeCanvas().canvas,
    tick: (ms?: number) => loopCallback?.(ms),
  };
}

describe('createPolaroidFilmScene', () => {
  it('vẽ ảnh phim tự sinh và lề giấy Polaroid bằng Canvas2dContextLike (kèm closePath và thoát an toàn khi null)', () => {
    const photo = createFakeCanvas(800, 800);
    paintPolaroidPhotoArtwork(photo.canvas, DEFAULT_POLAROID_FILM_PARAMS);
    expect(photo.ctx.closePath).toHaveBeenCalledTimes(1);
    expect(photo.ctx.fill).toHaveBeenCalled();

    const margin = createFakeCanvas(800, 140);
    paintPolaroidPaperMargin(margin.canvas, { ...DEFAULT_POLAROID_FILM_PARAMS, dateStamp: 'nov 29 · 2026' });
    expect(margin.fillTextCalls).toContain(DEFAULT_POLAROID_FILM_PARAMS.caption);
    expect(margin.fillTextCalls).toContain('NOV 29 · 2026');
    expect(margin.ctx.arc).toHaveBeenCalledWith(754, 94, 7, 0, Math.PI * 2);
    const narrow = createFakeCanvas(300, 140);
    paintPolaroidPaperMargin(narrow.canvas, { ...DEFAULT_POLAROID_FILM_PARAMS, caption: 'W'.repeat(44) });
    expect(narrow.fillTextCalls[0]?.endsWith('…')).toBe(true);

    const nullCanvas: CanvasSurfaceLike = { width: 800, height: 800, getContext: vi.fn(() => null) };
    expect(() => paintPolaroidPhotoArtwork(nullCanvas, DEFAULT_POLAROID_FILM_PARAMS)).not.toThrow();
    expect(() => paintPolaroidPaperMargin(nullCanvas, DEFAULT_POLAROID_FILM_PARAMS)).not.toThrow();
  });

  it('khởi tạo cảnh Polaroid, cập nhật tham số, chụp 1:1 & 4:5 và ghép composeSocialSlideCanvas', () => {
    const h = createHarness(800, 600);
    const controller = createPolaroidFilmScene(h.container, {
      devicePixelRatio: 2,
      createRenderer: () => h.renderer,
      createCanvas: h.createCanvas,
    });
    expect(controller.presetId).toBe(POLAROID_FILM_PRESET_ID);
    expect(controller.slug).toBe(POLAROID_FILM_SLUG);
    expect(controller.schemaVersion).toBe(POLAROID_FILM_SCHEMA_VERSION);

    h.tick(16);
    const { material } = extractPolaroid(h.captures[0]!.scene);
    expect(
      controller.updateParams({ caption: 'Kyoto Sunset', filmTint: '#FBBF24', grainAndWarmth: 0.9 }).ok,
    ).toBe(true);
    expect(material.uniforms.uGrainAndWarmth?.value).toBe(0.9);
    expect(controller.updateParams({ filmTint: 'invalid', floatTilt: 5 }).ok).toBe(false);

    controller.setPointerTilt(2, -2);
    h.tick(40);
    h.tick(60);
    controller.setReducedMotion(true);
    h.tick(100);
    expect(h.captures.at(-1)!.groupRotation).toEqual([
      POLAROID_FILM_HERO_KEYFRAME.presetPose?.pitchRad,
      POLAROID_FILM_HERO_KEYFRAME.presetPose?.yawRad,
      POLAROID_FILM_HERO_KEYFRAME.presetPose?.rollRad,
    ]);

    expect(controller.renderAtHeroKeyframe(1080, 1080).height).toBe(1080);
    expect(controller.renderAtHeroKeyframe(1080, 1350).height).toBe(1350);
    expect(() => controller.renderAtHeroKeyframe(-10, 1080)).toThrow(RangeError);
    expect(() => controller.renderAtHeroKeyframe(1080, 9000)).toThrow(RangeError);

    const slide = composeSocialSlideCanvas({
      controller,
      aspectRatio: SOCIAL_ASPECT_RATIO.SQUARE,
      baseParameters: { caption: 'Square Export Frame', filmTint: '#22D3EE' },
      createCanvas: h.createCanvas,
    });
    expect(slide.width).toBe(1080);
    expect(slide.height).toBe(1080);
    expect(controller.getParams().caption).toBe('Kyoto Sunset');
    controller.dispose();
  });

  it('chuyển đổi tuần tự cả 3 mẫu cảnh trên WebGLContextManager giữ activeContextCount <= 1 (NFR-2 / TC-025)', () => {
    const h = createHarness(800, 600);
    const createRenderer = vi.fn(() => h.renderer);
    const manager = createWebGLContextManager({ createRenderer });

    const lease1 = manager.acquire({
      presetId: TILT_CARD_PRESET_ID,
      mount: ({ renderer }) =>
        createTiltCardScene(h.container, {
          renderer,
          keepRendererAliveOnDispose: true,
          createCanvas: h.createCanvas,
        }),
    });
    expect(manager.getMetrics().activeContextCount).toBe(1);

    const lease2 = manager.acquire({
      presetId: GLITCH_TYPE_PRESET_ID,
      mount: ({ renderer }) =>
        createGlitchTypeScene(h.container, {
          renderer,
          keepRendererAliveOnDispose: true,
          createCanvas: h.createCanvas,
        }),
    });
    expect(lease1.isActive()).toBe(false);
    expect(manager.getMetrics().activeContextCount).toBe(1);

    const lease3 = manager.acquire({
      presetId: POLAROID_FILM_PRESET_ID,
      mount: ({ renderer }) =>
        createPolaroidFilmScene(h.container, {
          renderer,
          keepRendererAliveOnDispose: true,
          createCanvas: h.createCanvas,
        }),
    });
    expect(lease2.isActive()).toBe(false);
    expect(lease3.isActive()).toBe(true);
    expect(createRenderer).toHaveBeenCalledTimes(1);
    expect(h.renderer.dispose).not.toHaveBeenCalled();
    expect(manager.getMetrics().activeContextCount).toBeLessThanOrEqual(1);

    manager.dispose();
    expect(manager.getMetrics().activeContextCount).toBe(0);
    expect(h.renderer.dispose).toHaveBeenCalledTimes(1);
  });
});
