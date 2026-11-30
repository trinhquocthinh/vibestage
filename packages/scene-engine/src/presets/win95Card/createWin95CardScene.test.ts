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
import { EPIC2_SCENE_PRESETS, mountPresetScene } from '../mountPresetScene.js';
import { createWin95CardScene } from './createWin95CardScene.js';
import {
  WIN95_CARD_HERO_KEYFRAME,
  WIN95_CARD_PRESET_ID,
  WIN95_CARD_SCHEMA_VERSION,
  WIN95_CARD_SLUG,
} from './win95CardPreset.js';

interface Win95Capture {
  scene: THREE.Scene;
  windowRotation: [number, number, number];
  uTime: number;
  cameraAspect: number;
  maxNdc: number;
}

function maxProjectedBoxNdc(mesh: THREE.Mesh, camera: THREE.PerspectiveCamera): number {
  const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  let maxAbs = 0;
  for (let i = 0; i < pos.count; i += 1) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).project(camera);
    maxAbs = Math.max(maxAbs, Math.abs(v.x), Math.abs(v.y));
  }
  return maxAbs;
}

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

function findWin95Stage(scene: THREE.Scene) {
  const windowGroup = scene.children.find((c): c is THREE.Group => c instanceof THREE.Group);
  if (!windowGroup) return null;
  const meshes = windowGroup.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh);
  const dialogMesh = meshes.find((m) => Array.isArray(m.material) && m.geometry instanceof THREE.BoxGeometry);
  const shadowMesh = meshes.find((m) => m !== dialogMesh);
  if (!dialogMesh || !Array.isArray(dialogMesh.material) || !shadowMesh) return null;
  const frontMat = dialogMesh.material.find(
    (m): m is THREE.ShaderMaterial => m instanceof THREE.ShaderMaterial,
  );
  const sideMat = dialogMesh.material.find((m) => m !== frontMat);
  if (!frontMat || !sideMat) return null;
  const texture = frontMat.uniforms.uWindowTexture?.value as THREE.Texture;
  return { windowGroup, dialogMesh, shadowMesh, frontMat, sideMat, texture };
}

function createHarness() {
  const domElement = createFakeCanvas();
  let pixelRatio = 1;
  let loopCallback: ((time?: number) => void) | null = null;
  const captures: Win95Capture[] = [];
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
      const stage = findWin95Stage(scene);
      if (!stage) return;
      scene.updateMatrixWorld(true);
      camera.updateMatrixWorld(true);
      captures.push({
        scene,
        windowRotation: [
          stage.windowGroup.rotation.x,
          stage.windowGroup.rotation.y,
          stage.windowGroup.rotation.z,
        ],
        uTime: stage.frontMat.uniforms.uTime?.value as number,
        cameraAspect: camera.aspect,
        maxNdc: Math.max(
          maxProjectedBoxNdc(stage.dialogMesh, camera),
          maxProjectedBoxNdc(stage.shadowMesh, camera),
        ),
      });
    }),
    dispose: vi.fn(),
    forceContextLoss: vi.fn(),
  };
  const container: SceneContainerLike = { clientWidth: 800, clientHeight: 600, appendChild: vi.fn() };
  const createCanvas = () => createFakeCanvas();
  const mount = () =>
    createWin95CardScene(container, { devicePixelRatio: 2, createRenderer: () => renderer, createCanvas });
  return { container, renderer, captures, createCanvas, mount, tick: (ms?: number) => loopCallback?.(ms) };
}

describe('createWin95CardScene', () => {
  it('cập nhật texture hộp thoại và uniform CRT, xử lý nghiêng con trỏ, reducedMotion và resize', () => {
    const h = createHarness();
    const controller = h.mount();
    expect([controller.presetId, controller.slug, controller.schemaVersion]).toEqual([
      WIN95_CARD_PRESET_ID,
      WIN95_CARD_SLUG,
      WIN95_CARD_SCHEMA_VERSION,
    ]);

    h.tick(16);
    const stage = findWin95Stage(h.captures[0]!.scene)!;
    const versionBefore = stage.texture.version;
    expect(
      controller.updateParams({
        windowTitle: 'BUILD_95.EXE',
        titleBarColor: '#008080',
        crtScanline: 0.85,
        floatDepth: 0.9,
      }).ok,
    ).toBe(true);
    expect(stage.texture.version).toBeGreaterThan(versionBefore);
    expect(stage.frontMat.uniforms.uCrtScanline?.value).toBe(0.85);
    expect(controller.updateParams({ titleBarColor: 'invalid', crtScanline: 5 }).ok).toBe(false);

    controller.setPointerTilt(1.2, -1.1);
    h.tick(40);
    h.tick(80);
    expect(h.captures.at(-1)!.windowRotation).not.toEqual(h.captures[0]!.windowRotation);

    controller.resize(1200, 600);
    controller.setReducedMotion(true);
    h.tick(120);
    const reduced = h.captures.at(-1)!;
    expect(reduced.cameraAspect).toBeCloseTo(2, 5);
    expect(reduced.windowRotation).toEqual([
      WIN95_CARD_HERO_KEYFRAME.presetPose?.pitchRad,
      WIN95_CARD_HERO_KEYFRAME.presetPose?.yawRad,
      WIN95_CARD_HERO_KEYFRAME.presetPose?.rollRad,
    ]);
    controller.dispose();
  });

  it('chụp HeroKeyframe 1:1 & 4:5 (NDC <= 0.92), ghép SocialSlide, khôi phục khi lỗi và dispose sạch', () => {
    const h = createHarness();
    const controller = h.mount();
    controller.setPointerTilt(0.6, -0.5);
    h.tick(16);
    h.tick(52);
    const stage = findWin95Stage(h.captures.at(-1)!.scene)!;
    const liveRot = stage.windowGroup.rotation.toArray();
    const liveTime = stage.frontMat.uniforms.uTime?.value as number;
    const assertRestored = () => {
      expect(stage.windowGroup.rotation.toArray()).toEqual(liveRot);
      expect(stage.frontMat.uniforms.uTime?.value).toBe(liveTime);
    };

    for (const height of [1080, 1350]) {
      expect(controller.renderAtHeroKeyframe(1080, height).height).toBe(height);
      const cap = h.captures.at(-1)!;
      expect(cap.maxNdc).toBeLessThanOrEqual(0.92);
      expect(cap.uTime).toBe(1.4);
      assertRestored();
    }

    vi.mocked(h.renderer.render).mockImplementationOnce(() => {
      throw new Error('Lỗi kết xuất WebGL Win95 giả lập');
    });
    expect(() => controller.renderAtHeroKeyframe(1080, 1080)).toThrow('Lỗi kết xuất WebGL Win95 giả lập');
    assertRestored();

    const slide = composeSocialSlideCanvas({
      controller,
      aspectRatio: SOCIAL_ASPECT_RATIO.PORTRAIT,
      baseParameters: { windowTitle: 'SOCIAL_95.EXE', titleBarColor: '#FF5500' },
      createCanvas: h.createCanvas,
    });
    expect([slide.width, slide.height]).toEqual([1080, 1350]);

    const spies = [
      vi.spyOn(stage.dialogMesh.geometry, 'dispose'),
      vi.spyOn(stage.shadowMesh.geometry, 'dispose'),
      vi.spyOn(stage.frontMat, 'dispose'),
      vi.spyOn(stage.sideMat, 'dispose'),
      vi.spyOn(stage.texture, 'dispose'),
    ];
    controller.dispose();
    controller.dispose();
    spies.forEach((s) => expect(s).toHaveBeenCalledTimes(1));
    expect(
      [h.renderer.dispose, h.renderer.forceContextLoss].map((fn) => vi.mocked(fn).mock.calls.length),
    ).toEqual([1, 1]);
  });

  it('chuyển đổi tuần tự cả 5 mẫu trên WebGLContextManager giữ activeContextCount <= 1 (NFR-2 / TC-025)', () => {
    const h = createHarness();
    const createRenderer = vi.fn(() => h.renderer);
    const manager = createWebGLContextManager({ createRenderer });

    const leases = EPIC2_SCENE_PRESETS.map((preset) =>
      manager.acquire({
        presetId: preset.id,
        mount: ({ renderer }) =>
          mountPresetScene(preset.id, h.container, {
            renderer,
            keepRendererAliveOnDispose: true,
            createCanvas: h.createCanvas,
          }),
      }),
    );
    expect(leases.map((l) => l.isActive())).toEqual([false, false, false, false, true]);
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
