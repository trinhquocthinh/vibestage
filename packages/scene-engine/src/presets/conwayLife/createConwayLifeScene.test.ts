import { SOCIAL_ASPECT_RATIO } from '@vibestage/contracts';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { renderSocialSlide } from '../../canvas2d/renderSocialSlide.js';
import type {
  Canvas2dContextLike,
  CanvasSurfaceLike,
  SceneContainerLike,
  WebGLRendererLike,
} from '../../types/sceneEngineTypes.js';
import {
  CONWAY_LIFE_HERO_KEYFRAME,
  CONWAY_LIFE_PRESET_ID,
  CONWAY_LIFE_SCHEMA_VERSION,
  CONWAY_LIFE_SLUG,
  DEFAULT_CONWAY_LIFE_PARAMS,
} from './conwayLifePreset.js';
import { createConwayLifeScene } from './createConwayLifeScene.js';

function createFakeCanvas(width = 960, height = 1200) {
  const fillTextCalls: string[] = [];
  const ctx: Canvas2dContextLike = {
    fillStyle: '#000',
    strokeStyle: '#000',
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
    measureText: vi.fn((t: string) => ({ width: t.length * 24 })),
    fillText: vi.fn((t: string) => {
      fillTextCalls.push(t);
    }),
    drawImage: vi.fn(),
  };
  const canvas: CanvasSurfaceLike = {
    width,
    height,
    style: { width: '', height: '', display: '' },
    getContext: vi.fn(() => ctx),
    toBlob: (cb) => cb(new Blob(['png'], { type: 'image/png' })),
    remove: vi.fn(),
  };
  return { canvas, fillTextCalls };
}

function extractSlabStage(scene: THREE.Scene) {
  const slabMesh = scene.children.find(
    (c): c is THREE.Mesh => c instanceof THREE.Mesh && Array.isArray(c.material),
  );
  if (!slabMesh || !Array.isArray(slabMesh.material)) throw new Error('Không tìm thấy slabMesh.');
  const frontMat = slabMesh.material.find(
    (m): m is THREE.ShaderMaterial => m instanceof THREE.ShaderMaterial,
  );
  const rimMat = slabMesh.material.find((m) => m !== frontMat);
  if (!frontMat || !rimMat) throw new Error('Thiếu frontShaderMaterial hoặc rimMaterial.');
  const texture = frontMat.uniforms.uBoardTexture?.value as THREE.Texture;
  return { slabMesh, frontMat, rimMat, texture };
}

function maxProjectedSlabNdc(mesh: THREE.Mesh, camera: THREE.PerspectiveCamera): number {
  mesh.updateWorldMatrix(true, true);
  camera.updateMatrixWorld(true);
  const attr = mesh.geometry.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  let maxAbs = 0;
  for (let i = 0; i < attr.count; i += 1) {
    v.fromBufferAttribute(attr, i).applyMatrix4(mesh.matrixWorld).project(camera);
    maxAbs = Math.max(maxAbs, Math.abs(v.x), Math.abs(v.y));
  }
  return maxAbs;
}

function createHarness() {
  const dom = createFakeCanvas(800, 600);
  let dpr = 1;
  let loopCb: ((ms?: number) => void) | null = null;
  const captures: Array<{ rot: [number, number, number]; uTime: number; maxNdc: number }> = [];

  const renderer: WebGLRendererLike = {
    domElement: dom.canvas,
    setPixelRatio: vi.fn((v: number) => void (dpr = v)),
    getPixelRatio: vi.fn(() => dpr),
    setSize: vi.fn((w: number, h: number) => {
      dom.canvas.width = Math.round(w * dpr);
      dom.canvas.height = Math.round(h * dpr);
    }),
    setAnimationLoop: vi.fn((cb: ((ms?: number) => void) | null) => void (loopCb = cb)),
    render: vi.fn((sceneObj: THREE.Object3D, camObj: THREE.Camera) => {
      const { slabMesh, frontMat } = extractSlabStage(sceneObj as THREE.Scene);
      captures.push({
        rot: [slabMesh.rotation.x, slabMesh.rotation.y, slabMesh.rotation.z],
        uTime: frontMat.uniforms.uTime?.value as number,
        maxNdc: maxProjectedSlabNdc(slabMesh, camObj as THREE.PerspectiveCamera),
      });
    }),
    dispose: vi.fn(),
    forceContextLoss: vi.fn(),
  };

  return {
    renderer,
    container: { clientWidth: 640, clientHeight: 480, appendChild: vi.fn() } as SceneContainerLike,
    captures,
    tick: (ms: number) => loopCb?.(ms),
    createCanvas: () => createFakeCanvas().canvas,
  };
}

describe('createConwayLifeScene', () => {
  it('duy trì 60 FPS mượt mà bằng bộ tích lũy bước thời gian cố định không vẽ lại thừa texture', () => {
    const h = createHarness();
    const controller = createConwayLifeScene(h.container, {
      renderer: h.renderer,
      createCanvas: h.createCanvas,
      initialParams: { simulationSpeed: 5 },
    });

    expect([controller.presetId, controller.slug, controller.schemaVersion]).toEqual([
      CONWAY_LIFE_PRESET_ID,
      CONWAY_LIFE_SLUG,
      CONWAY_LIFE_SCHEMA_VERSION,
    ]);
    expect(controller.heroKeyframe).toEqual(CONWAY_LIFE_HERO_KEYFRAME);

    h.tick(16);
    const stage = extractSlabStage(vi.mocked(h.renderer.render).mock.calls[0]![0] as THREE.Scene);
    const vBefore = stage.texture.version;

    h.tick(32);
    h.tick(64);
    expect(h.captures.length).toBeGreaterThanOrEqual(3);
    expect(stage.texture.version).toBe(vBefore);

    h.tick(120);
    h.tick(180);
    h.tick(240);
    h.tick(300);
    expect(stage.texture.version).toBeGreaterThan(vBefore);
    controller.dispose();
  });

  it('cung cấp fallback tĩnh sạch khi reducedMotion & cập nhật tham số an toàn', () => {
    const h = createHarness();
    const controller = createConwayLifeScene(h.container, {
      renderer: h.renderer,
      createCanvas: h.createCanvas,
      reducedMotion: true,
    });
    h.tick(16);
    const stage = extractSlabStage(vi.mocked(h.renderer.render).mock.calls[0]![0] as THREE.Scene);
    const staticV = stage.texture.version;

    h.tick(300);
    h.tick(900);
    expect(h.captures.at(-1)!.uTime).toBe(2);
    expect(stage.texture.version).toBe(staticV);

    controller.setReducedMotion(false);
    h.tick(1200);
    expect(stage.texture.version).toBeGreaterThan(staticV);

    const afterLive = stage.texture.version;
    controller.setReducedMotion(true);
    h.tick(1250);
    expect(h.captures.at(-1)!.uTime).toBe(2);
    expect(stage.texture.version).toBeGreaterThan(afterLive);

    const vNoop = stage.texture.version;
    expect(controller.updateParams({ cellColor: DEFAULT_CONWAY_LIFE_PARAMS.cellColor }).ok).toBe(true);
    expect(stage.texture.version).toBe(vNoop);

    expect(controller.updateParams({ cellColor: '#38BDF8', glowStrength: 1.15, cellDensity: 0.45 }).ok).toBe(
      true,
    );
    expect(stage.texture.version).toBeGreaterThan(vNoop);
    expect(stage.frontMat.uniforms.uGlowStrength?.value).toBe(1.15);
    expect((stage.frontMat.uniforms.uCellColor?.value as THREE.Color).getHexString().toUpperCase()).toBe(
      '38BDF8',
    );
    expect(controller.updateParams({ simulationSpeed: 99 }).ok).toBe(false);
    controller.dispose();
  });

  it('chụp HeroKeyframe sắc nét (NDC <= 0.90) trên 1:1, 4:5, 16:9, xuất SocialSlide và dispose sạch', async () => {
    const h = createHarness();
    const controller = createConwayLifeScene(h.container, {
      renderer: h.renderer,
      createCanvas: h.createCanvas,
    });
    controller.setPointerTilt(0.4, -0.3);
    h.tick(16);
    const stage = extractSlabStage(vi.mocked(h.renderer.render).mock.calls[0]![0] as THREE.Scene);
    h.tick(240);
    const liveRot = stage.slabMesh.rotation.toArray();
    const liveTime = stage.frontMat.uniforms.uTime?.value;

    for (const [w, height] of [
      [1080, 1080],
      [1080, 1350],
      [1920, 1080],
    ] as const) {
      expect(controller.renderAtHeroKeyframe(w, height).height).toBe(height);
      const cap = h.captures.at(-1)!;
      expect(cap.maxNdc).toBeLessThanOrEqual(0.9);
      expect(cap.uTime).toBe(2);
      expect(stage.slabMesh.rotation.toArray()).toEqual(liveRot);
      expect(stage.frontMat.uniforms.uTime?.value).toBe(liveTime);
    }

    vi.mocked(h.renderer.render).mockImplementationOnce(() => {
      throw new Error('Giả lập lỗi kết xuất Conway');
    });
    expect(() => controller.renderAtHeroKeyframe(1080, 1080)).toThrow('Giả lập lỗi kết xuất Conway');
    expect(stage.slabMesh.rotation.toArray()).toEqual(liveRot);

    const slide = await renderSocialSlide({
      controller,
      aspectRatio: SOCIAL_ASPECT_RATIO.PORTRAIT,
      baseParameters: { headline: 'CELLULAR AUTOMATA STUDIO', cellColor: '#FF5500' },
      createCanvas: h.createCanvas,
    });
    expect([slide.width, slide.height]).toEqual([1080, 1350]);
    expect(controller.getParams().headline).toBe(DEFAULT_CONWAY_LIFE_PARAMS.headline);

    const spies = [
      vi.spyOn(stage.slabMesh.geometry, 'dispose'),
      vi.spyOn(stage.frontMat, 'dispose'),
      vi.spyOn(stage.rimMat as THREE.Material, 'dispose'),
      vi.spyOn(stage.texture, 'dispose'),
    ];
    controller.dispose();
    controller.dispose();
    spies.forEach((s) => expect(s).toHaveBeenCalledTimes(1));
  });
});
