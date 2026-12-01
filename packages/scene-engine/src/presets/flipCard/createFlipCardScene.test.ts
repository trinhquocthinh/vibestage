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
import { createFlipCardScene } from './createFlipCardScene.js';
import {
  DEFAULT_FLIP_CARD_PARAMS,
  FLIP_CARD_HERO_KEYFRAME,
  FLIP_CARD_PRESET_ID,
  FLIP_CARD_SCHEMA_VERSION,
  FLIP_CARD_SLUG,
} from './flipCardPreset.js';
import { paintFlipCardBack, paintFlipCardFront } from './paintFlipCardSurface.js';

function createFakeCanvas(width = 880, height = 1100) {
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
    fillText: vi.fn((t: string) => void fillTextCalls.push(t)),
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

function extractFlipStage(scene: THREE.Scene) {
  const pivot = scene.children.find((c): c is THREE.Group => c instanceof THREE.Group);
  if (!pivot) throw new Error('Không tìm thấy cardPivot.');
  const meshes = pivot.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh);
  const cardMesh = meshes.find((m) => Array.isArray(m.material));
  const haloRing = meshes.find((m) => !Array.isArray(m.material));
  if (!cardMesh || !Array.isArray(cardMesh.material) || !haloRing)
    throw new Error('Thiếu cardMesh/haloRing.');
  const frontMat = cardMesh.material[4] as THREE.ShaderMaterial;
  const backMat = cardMesh.material[5] as THREE.ShaderMaterial;
  const rimMat = cardMesh.material[0] as THREE.MeshStandardMaterial;
  const haloMat = haloRing.material as THREE.MeshBasicMaterial;
  const frontTex = frontMat.uniforms.uFaceTexture?.value as THREE.Texture;
  const backTex = backMat.uniforms.uFaceTexture?.value as THREE.Texture;
  return { pivot, cardMesh, haloRing, frontMat, backMat, rimMat, haloMat, frontTex, backTex };
}

function maxProjectedFlipNdc(
  pivot: THREE.Group,
  meshes: THREE.Mesh[],
  camera: THREE.PerspectiveCamera,
): number {
  pivot.updateWorldMatrix(true, true);
  camera.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  let maxAbs = 0;
  for (const mesh of meshes) {
    const attr = mesh.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < attr.count; i += 1) {
      v.fromBufferAttribute(attr, i).applyMatrix4(mesh.matrixWorld).project(camera);
      maxAbs = Math.max(maxAbs, Math.abs(v.x), Math.abs(v.y));
    }
  }
  return maxAbs;
}

function createHarness() {
  const dom = createFakeCanvas(800, 600);
  let dpr = 1;
  let loopCb: ((ms?: number) => void) | null = null;
  const captures: Array<{ yaw: number; uTime: number; uFlipAngle: number; maxNdc: number }> = [];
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
      const { pivot, cardMesh, haloRing, frontMat } = extractFlipStage(sceneObj as THREE.Scene);
      captures.push({
        yaw: pivot.rotation.y,
        uTime: frontMat.uniforms.uTime?.value as number,
        uFlipAngle: frontMat.uniforms.uFlipAngle?.value as number,
        maxNdc: maxProjectedFlipNdc(pivot, [cardMesh, haloRing], camObj as THREE.PerspectiveCamera),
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

describe('createFlipCardScene', () => {
  it('vẽ đầy đủ mặt trước/sau 2D với monogram từ profileName và nhãn chuẩn', () => {
    const front = createFakeCanvas();
    const back = createFakeCanvas();
    paintFlipCardFront(front.canvas, DEFAULT_FLIP_CARD_PARAMS);
    paintFlipCardBack(back.canvas, DEFAULT_FLIP_CARD_PARAMS);

    expect(front.fillTextCalls).toContain('01 // FRONT IDENTITY');
    expect(front.fillTextCalls).toContain('MN');
    expect(front.fillTextCalls.join(' ')).toContain('MINH NGUYEN');
    expect(back.fillTextCalls).toContain('02 // BACK DOSSIER');
    expect(back.fillTextCalls.join(' ')).toContain(DEFAULT_FLIP_CARD_PARAMS.backTag);
  });

  it('cập nhật uniform zero-GC, chạy lật động & giữ tư thế tĩnh khi reducedMotion', () => {
    const h = createHarness();
    const controller = createFlipCardScene(h.container, {
      renderer: h.renderer,
      createCanvas: h.createCanvas,
    });
    expect([controller.presetId, controller.slug, controller.schemaVersion]).toEqual([
      FLIP_CARD_PRESET_ID,
      FLIP_CARD_SLUG,
      FLIP_CARD_SCHEMA_VERSION,
    ]);
    expect(controller.heroKeyframe).toEqual(FLIP_CARD_HERO_KEYFRAME);

    h.tick(16);
    const stage = extractFlipStage(vi.mocked(h.renderer.render).mock.calls[0]![0] as THREE.Scene);
    const frontV0 = stage.frontTex.version;
    const backV0 = stage.backTex.version;

    expect(controller.updateParams({ flipProgress: DEFAULT_FLIP_CARD_PARAMS.flipProgress }).ok).toBe(true);
    expect([stage.frontTex.version, stage.backTex.version]).toEqual([frontV0, backV0]);

    expect(
      controller.updateParams({
        profileName: 'AN TRAN // SHADER ARCHITECT',
        backHeadline: 'CRAFTING REALTIME WEBGL',
        accentColor: '#38BDF8',
        flipProgress: 0.5,
      }).ok,
    ).toBe(true);
    expect(stage.frontTex.version).toBeGreaterThan(frontV0);
    expect(stage.backTex.version).toBeGreaterThan(backV0);
    expect(stage.rimMat.color.getHexString().toUpperCase()).toBe('38BDF8');
    expect(stage.haloMat.color.getHexString().toUpperCase()).toBe('38BDF8');
    expect(controller.updateParams({ flipProgress: 3 }).ok).toBe(false);

    controller.setPointerTilt(0.8, -0.4);
    h.tick(100);
    h.tick(140);
    const liveYaw = h.captures.at(-1)!.yaw;
    expect(liveYaw).toBeGreaterThan(0);

    controller.setReducedMotion(true);
    h.tick(200);
    expect(h.captures.at(-1)!.yaw).toBeCloseTo(0.28 + 0.5 * Math.PI, 4);
    controller.dispose();
  });

  it('chụp HeroKeyframe Front (flip=0) & Back (flip=1) với NDC <= 0.90 trên 1:1/4:5/16:9 và dispose sạch', async () => {
    const h = createHarness();
    const controller = createFlipCardScene(h.container, {
      renderer: h.renderer,
      createCanvas: h.createCanvas,
    });
    h.tick(16);
    const stage = extractFlipStage(vi.mocked(h.renderer.render).mock.calls[0]![0] as THREE.Scene);
    h.tick(180);
    const savedRot = stage.pivot.rotation.toArray();
    const savedTime = stage.frontMat.uniforms.uTime?.value;

    for (const flipProgress of [0, 1]) {
      expect(controller.updateParams({ flipProgress }).ok).toBe(true);
      for (const [w, height] of [
        [1080, 1080],
        [1080, 1350],
        [1920, 1080],
      ] as const) {
        expect(controller.renderAtHeroKeyframe(w, height).height).toBe(height);
        const cap = h.captures.at(-1)!;
        expect(cap.maxNdc).toBeLessThanOrEqual(0.9);
        expect(cap.uTime).toBe(1.6);
        expect(cap.yaw).toBeCloseTo(0.28 + flipProgress * Math.PI, 4);
      }
    }

    vi.mocked(h.renderer.render).mockImplementationOnce(() => {
      throw new Error('Giả lập lỗi WebGL FlipCard');
    });
    expect(() => controller.renderAtHeroKeyframe(1080, 1080)).toThrow('Giả lập lỗi WebGL FlipCard');
    expect(stage.pivot.rotation.toArray()).toEqual(savedRot);
    expect(stage.frontMat.uniforms.uTime?.value).toBe(savedTime);

    const exported = await renderSocialSlide({
      controller,
      aspectRatio: SOCIAL_ASPECT_RATIO.PORTRAIT,
      baseParameters: { flipProgress: 1, backHeadline: 'COLLAB READY' },
      createCanvas: h.createCanvas,
    });
    expect([exported.width, exported.height]).toEqual([1080, 1350]);
    expect(controller.getParams().backHeadline).toBe(DEFAULT_FLIP_CARD_PARAMS.backHeadline);

    const spies = [
      vi.spyOn(stage.cardMesh.geometry, 'dispose'),
      vi.spyOn(stage.haloRing.geometry, 'dispose'),
      vi.spyOn(stage.frontMat, 'dispose'),
      vi.spyOn(stage.backMat, 'dispose'),
      vi.spyOn(stage.rimMat, 'dispose'),
      vi.spyOn(stage.haloMat, 'dispose'),
      vi.spyOn(stage.frontTex, 'dispose'),
      vi.spyOn(stage.backTex, 'dispose'),
    ];
    controller.dispose();
    controller.dispose();
    spies.forEach((s) => expect(s).toHaveBeenCalledTimes(1));
  });
});
