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
import { createPolaroidFilmScene } from '../polaroidFilm/createPolaroidFilmScene.js';
import { POLAROID_FILM_PRESET_ID } from '../polaroidFilm/polaroidFilmPreset.js';
import { createTiltCardScene } from '../tiltCard/createTiltCardScene.js';
import { TILT_CARD_PRESET_ID } from '../tiltCard/tiltCardPreset.js';
import { createCubeShowcaseScene } from './createCubeShowcaseScene.js';
import {
  CUBE_SHOWCASE_HERO_KEYFRAME,
  CUBE_SHOWCASE_PRESET_ID,
  CUBE_SHOWCASE_SCHEMA_VERSION,
  CUBE_SHOWCASE_SLUG,
} from './cubeShowcasePreset.js';

interface CubeCapture {
  scene: THREE.Scene;
  cubeRotation: [number, number, number];
  uTimes: number[];
  cameraAspect: number;
  maxNdc: number;
}

function maxProjectedNdc(mesh: THREE.Mesh, camera: THREE.PerspectiveCamera): number {
  const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  let maxAbs = 0;
  for (let i = 0; i < pos.count; i += 1) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).project(camera);
    maxAbs = Math.max(maxAbs, Math.abs(v.x), Math.abs(v.y));
  }
  return maxAbs;
}

function createFakeCanvas(w = 768, h = 768): CanvasSurfaceLike {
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
    measureText: vi.fn((t: string) => ({ width: t.length * 18 })),
    fillText: noop(),
    drawImage: noop(),
  };
  return { width: w, height: h, getContext: vi.fn(() => ctx), remove: noop() };
}

function findCubeStage(scene: THREE.Scene) {
  const cubeGroup = scene.children.find((c): c is THREE.Group => c instanceof THREE.Group);
  const cubeMesh = cubeGroup?.children.find((c): c is THREE.Mesh => c instanceof THREE.Mesh);
  const orbitRing = scene.children.find(
    (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.material instanceof THREE.MeshBasicMaterial,
  );
  if (!cubeGroup || !cubeMesh || !Array.isArray(cubeMesh.material) || !orbitRing) return null;
  const uniqueShaders = [...new Set(cubeMesh.material)] as THREE.ShaderMaterial[];
  const textures = uniqueShaders.map((m) => m.uniforms.uFaceTexture?.value as THREE.Texture);
  const ringMat = orbitRing.material as THREE.MeshBasicMaterial;
  return { cubeGroup, cubeMesh, orbitRing, ringMat, uniqueShaders, textures };
}

function createHarness() {
  const domElement = createFakeCanvas();
  let pixelRatio = 1;
  let loopCallback: ((time?: number) => void) | null = null;
  const captures: CubeCapture[] = [];
  const renderer: WebGLRendererLike = {
    domElement,
    setPixelRatio: vi.fn((v: number) => void (pixelRatio = v)),
    getPixelRatio: vi.fn(() => pixelRatio),
    setSize: vi.fn((w: number, h: number) => {
      domElement.width = Math.round(w * pixelRatio);
      domElement.height = Math.round(h * pixelRatio);
    }),
    setAnimationLoop: vi.fn((cb: ((time?: number) => void) | null) => void (loopCallback = cb)),
    render: vi.fn((sceneObj: THREE.Object3D, camObj: THREE.Camera) => {
      const scene = sceneObj as THREE.Scene;
      const camera = camObj as THREE.PerspectiveCamera;
      const stage = findCubeStage(scene);
      if (!stage) return;
      scene.updateMatrixWorld(true);
      camera.updateMatrixWorld(true);
      captures.push({
        scene,
        cubeRotation: [stage.cubeGroup.rotation.x, stage.cubeGroup.rotation.y, stage.cubeGroup.rotation.z],
        uTimes: stage.uniqueShaders.map((m) => m.uniforms.uTime?.value as number),
        cameraAspect: camera.aspect,
        maxNdc: Math.max(maxProjectedNdc(stage.cubeMesh, camera), maxProjectedNdc(stage.orbitRing, camera)),
      });
    }),
    dispose: vi.fn(),
    forceContextLoss: vi.fn(),
  };
  const container: SceneContainerLike = { clientWidth: 800, clientHeight: 600, appendChild: vi.fn() };
  const createCanvas = () => createFakeCanvas();
  const mount = () =>
    createCubeShowcaseScene(container, { devicePixelRatio: 2, createRenderer: () => renderer, createCanvas });
  return { container, renderer, captures, createCanvas, mount, tick: (ms?: number) => loopCallback?.(ms) };
}

describe('createCubeShowcaseScene', () => {
  it('cập nhật cả 4 texture và uniform, xử lý xoay tương tác, reducedMotion và resize', () => {
    const h = createHarness();
    const controller = h.mount();
    expect([controller.presetId, controller.slug, controller.schemaVersion]).toEqual([
      CUBE_SHOWCASE_PRESET_ID,
      CUBE_SHOWCASE_SLUG,
      CUBE_SHOWCASE_SCHEMA_VERSION,
    ]);

    h.tick(16);
    const stage = findCubeStage(h.captures[0]!.scene)!;
    const versionsBefore = stage.textures.map((t) => t.version);
    expect(
      controller.updateParams({
        primaryTitle: 'EDGE V3',
        accentColor: '#22D3EE',
        rimGlow: 1.25,
        spinSpeed: 1.2,
      }).ok,
    ).toBe(true);
    stage.textures.forEach((t, i) => expect(t.version).toBeGreaterThan(versionsBefore[i]!));
    stage.uniqueShaders.forEach((m) => {
      expect(m.uniforms.uRimGlow?.value).toBe(1.25);
      expect((m.uniforms.uAccentColor?.value as THREE.Color).getHexString().toUpperCase()).toBe('22D3EE');
    });
    expect(stage.ringMat.color.getHexString().toUpperCase()).toBe('22D3EE');
    expect(controller.updateParams({ accentColor: 'bad', rimGlow: 9 }).ok).toBe(false);

    controller.setPointerTilt(1.8, -1.5);
    h.tick(40);
    h.tick(72);
    expect(h.captures.at(-1)!.cubeRotation).not.toEqual(h.captures[0]!.cubeRotation);

    controller.resize(1200, 600);
    controller.setReducedMotion(true);
    h.tick(120);
    const reduced = h.captures.at(-1)!;
    expect(reduced.cameraAspect).toBeCloseTo(2, 5);
    expect(reduced.cubeRotation).toEqual([
      CUBE_SHOWCASE_HERO_KEYFRAME.presetPose?.pitchRad,
      CUBE_SHOWCASE_HERO_KEYFRAME.presetPose?.yawRad,
      CUBE_SHOWCASE_HERO_KEYFRAME.presetPose?.rollRad,
    ]);
    controller.dispose();
  });

  it('chụp HeroKeyframe 1:1 & 4:5, ghép SocialSlide, khôi phục khi render lỗi và dispose sạch & idempotent', () => {
    const h = createHarness();
    const controller = h.mount();
    controller.setPointerTilt(0.7, -0.4);
    h.tick(16);
    h.tick(48);
    const stage = findCubeStage(h.captures.at(-1)!.scene)!;
    const liveCubeRot = stage.cubeGroup.rotation.toArray();
    const liveRingRot = stage.orbitRing.rotation.toArray();
    const liveTimes = stage.uniqueShaders.map((m) => m.uniforms.uTime?.value as number);
    const assertRestored = () => {
      expect(stage.cubeGroup.rotation.toArray()).toEqual(liveCubeRot);
      expect(stage.orbitRing.rotation.toArray()).toEqual(liveRingRot);
      expect(stage.uniqueShaders.map((m) => m.uniforms.uTime?.value)).toEqual(liveTimes);
    };

    for (const height of [1080, 1350]) {
      expect(controller.renderAtHeroKeyframe(1080, height).height).toBe(height);
      const cap = h.captures.at(-1)!;
      expect(cap.maxNdc).toBeLessThanOrEqual(0.92);
      expect(cap.uTimes).toEqual([1.5, 1.5, 1.5, 1.5]);
      assertRestored();
    }

    vi.mocked(h.renderer.render).mockImplementationOnce(() => {
      throw new Error('Lỗi kết xuất WebGL giả lập');
    });
    expect(() => controller.renderAtHeroKeyframe(1080, 1080)).toThrow('Lỗi kết xuất WebGL giả lập');
    assertRestored();

    const slide = composeSocialSlideCanvas({
      controller,
      aspectRatio: SOCIAL_ASPECT_RATIO.PORTRAIT,
      baseParameters: { primaryTitle: 'SOCIAL HERO CUBE', accentColor: '#FBBF24' },
      createCanvas: h.createCanvas,
    });
    expect([slide.width, slide.height]).toEqual([1080, 1350]);

    const spies = [
      vi.spyOn(stage.cubeMesh.geometry, 'dispose'),
      vi.spyOn(stage.orbitRing.geometry, 'dispose'),
      ...[...stage.uniqueShaders, stage.ringMat].map((m) => vi.spyOn(m, 'dispose')),
      ...stage.textures.map((t) => vi.spyOn(t, 'dispose')),
    ];
    controller.dispose();
    controller.dispose();
    spies.forEach((s) => expect(s).toHaveBeenCalledTimes(1));
    expect(
      [h.renderer.dispose, h.renderer.forceContextLoss].map((fn) => vi.mocked(fn).mock.calls.length),
    ).toEqual([1, 1]);
  });

  it('chuyển đổi tuần tự cả 4 mẫu trên WebGLContextManager giữ activeContextCount <= 1 (NFR-2 / TC-025)', () => {
    const h = createHarness();
    const createRenderer = vi.fn(() => h.renderer);
    const manager = createWebGLContextManager({ createRenderer });
    const presets = [
      [TILT_CARD_PRESET_ID, createTiltCardScene],
      [GLITCH_TYPE_PRESET_ID, createGlitchTypeScene],
      [POLAROID_FILM_PRESET_ID, createPolaroidFilmScene],
      [CUBE_SHOWCASE_PRESET_ID, createCubeShowcaseScene],
    ] as const;

    const leases = presets.map(([presetId, factory]) =>
      manager.acquire({
        presetId,
        mount: ({ renderer }) =>
          factory(h.container, { renderer, keepRendererAliveOnDispose: true, createCanvas: h.createCanvas }),
      }),
    );
    expect(leases.map((l) => l.isActive())).toEqual([false, false, false, true]);
    expect([vi.mocked(createRenderer).mock.calls.length, manager.getMetrics().activeContextCount]).toEqual([
      1, 1,
    ]);
    manager.dispose();
    expect([
      manager.getMetrics().activeContextCount,
      vi.mocked(h.renderer.dispose).mock.calls.length,
    ]).toEqual([0, 1]);
  });
});
