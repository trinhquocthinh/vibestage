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
import { createVariableFontScene } from './createVariableFontScene.js';
import { paintVariableFontSurface } from './paintVariableFontSurface.js';
import {
  DEFAULT_VARIABLE_FONT_PARAMS,
  VARIABLE_FONT_HERO_KEYFRAME,
  VARIABLE_FONT_PRESET_ID,
  VARIABLE_FONT_SCHEMA_VERSION,
  VARIABLE_FONT_SLUG,
} from './variableFontPreset.js';

function createFakeCanvas(width = 1024, height = 1280) {
  const fontCalls: string[] = [];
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
    measureText: vi.fn((text: string) => ({ width: text.length * 36 })),
    fillText: vi.fn((text: string) => {
      fontCalls.push(ctx.font);
      fillTextCalls.push(text);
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
  return { canvas, ctx, fontCalls, fillTextCalls };
}

function extractRibbonStage(scene: THREE.Scene) {
  const ribbonGroup = scene.children.find((child): child is THREE.Group => child instanceof THREE.Group);
  if (!ribbonGroup) throw new Error('Không tìm thấy ribbonGroup.');
  const meshes = ribbonGroup.children.filter((child): child is THREE.Mesh => child instanceof THREE.Mesh);
  const ribbonMesh = meshes.find((m) => m.material instanceof THREE.ShaderMaterial);
  const frameMesh = meshes.find((m) => m !== ribbonMesh);
  if (!ribbonMesh || !(ribbonMesh.material instanceof THREE.ShaderMaterial) || !frameMesh) {
    throw new Error('Thiếu ribbonMesh ShaderMaterial hoặc frameMesh.');
  }
  const texture = ribbonMesh.material.uniforms.uSpecimenTexture?.value as THREE.Texture;
  return { ribbonGroup, ribbonMesh, frameMesh, material: ribbonMesh.material, texture };
}

function maxProjectedRibbonNdc(
  ribbonGroup: THREE.Group,
  ribbonMesh: THREE.Mesh,
  frameMesh: THREE.Mesh,
  camera: THREE.PerspectiveCamera,
): number {
  ribbonGroup.updateWorldMatrix(true, true);
  camera.updateMatrixWorld(true);
  const pos = new THREE.Vector3();
  let maxAbs = 0;
  for (const mesh of [ribbonMesh, frameMesh]) {
    const attr = mesh.geometry.attributes.position as THREE.BufferAttribute;
    const zOffsets = mesh === ribbonMesh ? [-0.14, 0.14] : [0];
    for (let i = 0; i < attr.count; i += 1) {
      for (const dz of zOffsets) {
        pos.fromBufferAttribute(attr, i);
        pos.z += dz;
        pos.applyMatrix4(mesh.matrixWorld).project(camera);
        maxAbs = Math.max(maxAbs, Math.abs(pos.x), Math.abs(pos.y));
      }
    }
  }
  return maxAbs;
}

function createHarness() {
  const dom = createFakeCanvas(800, 600);
  let dpr = 1;
  let loopCb: ((time?: number) => void) | null = null;
  const captures: Array<{
    rot: [number, number, number];
    uTime: number;
    uPointer: [number, number];
    maxNdc: number;
  }> = [];

  const renderer: WebGLRendererLike = {
    domElement: dom.canvas,
    setPixelRatio: vi.fn((v: number) => void (dpr = v)),
    getPixelRatio: vi.fn(() => dpr),
    setSize: vi.fn((w: number, h: number) => {
      dom.canvas.width = Math.round(w * dpr);
      dom.canvas.height = Math.round(h * dpr);
    }),
    setAnimationLoop: vi.fn((cb: ((time?: number) => void) | null) => void (loopCb = cb)),
    render: vi.fn((sceneObj: THREE.Object3D, camObj: THREE.Camera) => {
      const { ribbonGroup, ribbonMesh, frameMesh, material } = extractRibbonStage(sceneObj as THREE.Scene);
      const ptr = material.uniforms.uPointer?.value as THREE.Vector2;
      captures.push({
        rot: [ribbonGroup.rotation.x, ribbonGroup.rotation.y, ribbonGroup.rotation.z],
        uTime: material.uniforms.uTime?.value as number,
        uPointer: [ptr.x, ptr.y],
        maxNdc: maxProjectedRibbonNdc(ribbonGroup, ribbonMesh, frameMesh, camObj as THREE.PerspectiveCamera),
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

describe('createVariableFontScene', () => {
  it('vẽ 5 hàng Variable Weight Cascade hỗ trợ Tiếng Việt & chỉ số trục trên Canvas 2D', () => {
    const surface = createFakeCanvas();
    paintVariableFontSurface(surface.canvas, {
      ...DEFAULT_VARIABLE_FONT_PARAMS,
      displayPhrase: 'CHỮ BIẾN THIÊN ĐỘNG HỌC',
      axisCaption: 'WGHT 100-900 // VIỆT HÓA',
      weightAxis: 900,
      weightContrast: 0.85,
    });

    expect(surface.fillTextCalls).toContain('WGHT 100-900 // VIỆT HÓA');
    expect(surface.fillTextCalls.filter((t) => t === 'CHỮ BIẾN THIÊN ĐỘNG HỌC')).toHaveLength(5);
    const variableFonts = surface.fontCalls.filter((f) => f.includes('Inter Variable'));
    expect(variableFonts.length).toBeGreaterThanOrEqual(5);
    expect(new Set(variableFonts.map((f) => f.split(' ')[0])).size).toBeGreaterThanOrEqual(3);
  });

  it('cập nhật tham số, vẽ lại texture, chạy vòng lặp động & resize an toàn', () => {
    const h = createHarness();
    const controller = createVariableFontScene(
      { clientWidth: 120, clientHeight: 80, appendChild: vi.fn() },
      { renderer: h.renderer, createCanvas: h.createCanvas },
    );
    expect(h.renderer.setSize).toHaveBeenCalledWith(300, 300, false);

    h.tick(16);
    const stage = extractRibbonStage(vi.mocked(h.renderer.render).mock.calls[0]![0] as THREE.Scene);

    expect([controller.presetId, controller.slug, controller.schemaVersion]).toEqual([
      VARIABLE_FONT_PRESET_ID,
      VARIABLE_FONT_SLUG,
      VARIABLE_FONT_SCHEMA_VERSION,
    ]);
    expect(controller.heroKeyframe).toEqual(VARIABLE_FONT_HERO_KEYFRAME);

    const versionBefore = stage.texture.version;
    const same = controller.updateParams({ inkColor: DEFAULT_VARIABLE_FONT_PARAMS.inkColor });
    expect(same.ok).toBe(true);
    expect(stage.texture.version).toBe(versionBefore);

    const updated = controller.updateParams({
      displayPhrase: 'AXIS 900 BOLD',
      inkColor: '#38BDF8',
      weightContrast: 0.9,
      waveAmplitude: 0.85,
    });
    expect(updated.ok).toBe(true);
    expect(stage.texture.version).toBeGreaterThan(versionBefore);
    expect(stage.material.uniforms.uWeightContrast?.value).toBe(0.9);
    expect(stage.material.uniforms.uWaveAmplitude?.value).toBe(0.85);
    expect((stage.material.uniforms.uInkColor?.value as THREE.Color).getHexString().toUpperCase()).toBe(
      '38BDF8',
    );

    expect(controller.updateParams({ weightAxis: 1200 }).ok).toBe(false);

    controller.setPointerTilt(0.75, -0.5);
    h.tick(100);
    h.tick(132);
    expect(h.captures.at(-1)!.rot[1]).toBeGreaterThan(0);

    controller.setReducedMotion(true);
    h.tick(160);
    expect(h.captures.at(-1)!.uTime).toBe(1.45);
    expect(h.captures.at(-1)!.uPointer).toEqual([0, 0]);
    controller.setReducedMotion(false);
    controller.resize(1200, 600);
    expect(h.renderer.setSize).toHaveBeenLastCalledWith(1200, 600, false);
    controller.dispose();
  });

  it('chụp HeroKeyframe sắc nét (NDC <= 0.90) trên 1:1, 4:5, 16:9, xuất SocialSlide và dispose 1 lần', async () => {
    const h = createHarness();
    const controller = createVariableFontScene(h.container, {
      renderer: h.renderer,
      createCanvas: h.createCanvas,
    });
    controller.setPointerTilt(0.5, 0.25);
    h.tick(16);
    const stage = extractRibbonStage(vi.mocked(h.renderer.render).mock.calls[0]![0] as THREE.Scene);
    h.tick(200);
    h.tick(250);
    const liveRot = stage.ribbonGroup.rotation.toArray();
    const liveTime = stage.material.uniforms.uTime?.value;
    const livePtr = (stage.material.uniforms.uPointer?.value as THREE.Vector2).toArray();

    for (const [w, height] of [
      [1080, 1080],
      [1080, 1350],
      [1920, 1080],
    ] as const) {
      const snap = controller.renderAtHeroKeyframe(w, height);
      expect([snap.width, snap.height]).toEqual([w, height]);
      const cap = h.captures.at(-1)!;
      expect(cap.maxNdc).toBeLessThanOrEqual(0.9);
      expect(cap.uTime).toBe(1.45);
      expect(cap.uPointer).toEqual([0, 0]);
      expect(stage.ribbonGroup.rotation.toArray()).toEqual(liveRot);
      expect(stage.material.uniforms.uTime?.value).toBe(liveTime);
      expect((stage.material.uniforms.uPointer?.value as THREE.Vector2).toArray()).toEqual(livePtr);
    }

    vi.mocked(h.renderer.render).mockImplementationOnce(() => {
      throw new Error('Giả lập lỗi WebGL');
    });
    expect(() => controller.renderAtHeroKeyframe(1080, 1080)).toThrow('Giả lập lỗi WebGL');
    expect(stage.ribbonGroup.rotation.toArray()).toEqual(liveRot);

    const exported = await renderSocialSlide({
      controller,
      aspectRatio: SOCIAL_ASPECT_RATIO.PORTRAIT,
      baseParameters: { displayPhrase: 'SOCIAL KIT EXPORT', weightAxis: 850 },
      createCanvas: h.createCanvas,
    });
    expect([exported.width, exported.height]).toEqual([1080, 1350]);
    expect(controller.getParams().displayPhrase).toBe(DEFAULT_VARIABLE_FONT_PARAMS.displayPhrase);

    const spies = [
      vi.spyOn(stage.ribbonMesh.geometry, 'dispose'),
      vi.spyOn(stage.frameMesh.geometry, 'dispose'),
      vi.spyOn(stage.material, 'dispose'),
      vi.spyOn(stage.frameMesh.material as THREE.Material, 'dispose'),
      vi.spyOn(stage.texture, 'dispose'),
    ];
    controller.dispose();
    controller.dispose();
    spies.forEach((s) => expect(s).toHaveBeenCalledTimes(1));
  });
});
