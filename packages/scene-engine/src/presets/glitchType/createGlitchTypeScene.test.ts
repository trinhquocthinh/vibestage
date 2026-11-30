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
import { createGlitchTypeScene } from './createGlitchTypeScene.js';
import {
  DEFAULT_GLITCH_TYPE_PARAMS,
  GLITCH_TYPE_HERO_KEYFRAME,
  GLITCH_TYPE_PRESET_ID,
  GLITCH_TYPE_SCHEMA_VERSION,
  GLITCH_TYPE_SLUG,
} from './glitchTypePreset.js';
import { paintGlitchTypeSurface } from './paintGlitchTypeSurface.js';

interface GlitchRenderCapture {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  planeRotation: [number, number, number];
  uTime: number;
  uPointer: [number, number];
  cameraPosition: [number, number, number];
  cameraAspect: number;
}

function createFakeCanvas() {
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
    measureText: vi.fn((text: string) => ({ width: text.length * 24 })),
    fillText: vi.fn((text: string) => {
      fillTextCalls.push(text);
    }),
    drawImage: vi.fn(),
  };
  const remove = vi.fn();
  const canvas: CanvasSurfaceLike = {
    width: 1024,
    height: 1280,
    style: { width: '', height: '', display: '' },
    getContext: vi.fn(() => ctx),
    remove,
  };
  return { canvas, ctx, remove, fillTextCalls };
}

function extractPlane(scene: THREE.Scene) {
  const plane = scene.children.find(
    (child): child is THREE.Mesh =>
      child instanceof THREE.Mesh && child.material instanceof THREE.ShaderMaterial,
  );
  if (!plane || !(plane.material instanceof THREE.ShaderMaterial)) {
    throw new Error('Không tìm thấy plane dùng ShaderMaterial.');
  }
  return { plane, material: plane.material };
}

function createHarness(initialWidth = 640, initialHeight = 480) {
  const rendererDom = createFakeCanvas();
  let pixelRatio = 1;
  let loopCallback: ((time?: number) => void) | null = null;
  const captures: GlitchRenderCapture[] = [];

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
      const { plane, material } = extractPlane(scene);
      const ptr = material.uniforms.uPointer?.value as THREE.Vector2;
      captures.push({
        scene,
        camera,
        planeRotation: [plane.rotation.x, plane.rotation.y, plane.rotation.z],
        uTime: material.uniforms.uTime?.value as number,
        uPointer: [ptr.x, ptr.y],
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

describe('createGlitchTypeScene', () => {
  it('vẽ bề mặt chữ Glitch bằng Canvas2dContextLike (không phụ thuộc strokeRect) và thoát an toàn khi null', () => {
    const fake = createFakeCanvas();
    paintGlitchTypeSurface(fake.canvas, {
      ...DEFAULT_GLITCH_TYPE_PARAMS,
      statement: 'build sharp kinetic visuals every day',
      monoTag: 'studio // live',
    });
    expect(fake.ctx.stroke).toHaveBeenCalledTimes(1);
    expect(fake.fillTextCalls).toContain('STUDIO // LIVE');
    expect(fake.fillTextCalls).toContain('GLITCH.SHADER // 1080×1350');
    expect(fake.fillTextCalls.some((t) => t.includes('BUILD'))).toBe(true);

    const nullCanvas: CanvasSurfaceLike = { width: 1024, height: 1280, getContext: vi.fn(() => null) };
    expect(() => paintGlitchTypeSurface(nullCanvas, DEFAULT_GLITCH_TYPE_PARAMS)).not.toThrow();
  });

  it('khởi tạo cảnh Glitch Type, cập nhật tham số hợp lệ/sai miền và xử lý chuyển động', () => {
    const h = createHarness(800, 600);
    const controller = createGlitchTypeScene(h.container, {
      devicePixelRatio: 3,
      createRenderer: () => h.renderer,
      createCanvas: h.createCanvas,
    });

    expect(controller.presetId).toBe(GLITCH_TYPE_PRESET_ID);
    expect(controller.slug).toBe(GLITCH_TYPE_SLUG);
    expect(controller.schemaVersion).toBe(GLITCH_TYPE_SCHEMA_VERSION);
    expect(h.renderer.setPixelRatio).toHaveBeenCalledWith(2);

    h.tick(16);
    const { material } = extractPlane(h.captures[0]!.scene);
    const ok = controller.updateParams({
      statement: 'SHIP SHARP MOTION',
      accentColor: '#22D3EE',
      glitchIntensity: 0.9,
      waveSpeed: 1.5,
    });
    expect(ok.ok).toBe(true);
    expect(material.uniforms.uGlitchIntensity?.value).toBe(0.9);
    expect(material.uniforms.uWaveSpeed?.value).toBe(1.5);

    const bad = controller.updateParams({ accentColor: 'bad', waveSpeed: 99 });
    expect(bad.ok).toBe(false);
    expect(controller.getParams().accentColor).toBe('#22D3EE');

    controller.setPointerTilt(3, -3);
    h.tick(50);
    h.tick(66);
    expect(h.captures.at(-1)!.planeRotation[1]).not.toBe(0);

    controller.resize(1200, 600);
    controller.setReducedMotion(true);
    h.tick(100);
    const reduced = h.captures.at(-1)!;
    expect(reduced.cameraAspect).toBeCloseTo(2, 5);
    expect(reduced.uTime).toBe(GLITCH_TYPE_HERO_KEYFRAME.presetPose?.elapsedSec);
    expect(reduced.planeRotation).toEqual([
      GLITCH_TYPE_HERO_KEYFRAME.presetPose?.pitchRad,
      GLITCH_TYPE_HERO_KEYFRAME.presetPose?.yawRad,
      GLITCH_TYPE_HERO_KEYFRAME.presetPose?.rollRad,
    ]);
    controller.dispose();
  });

  it('chụp renderAtHeroKeyframe 1:1 & 4:5 (đặt uPointer = 0,0 rồi khôi phục kể cả khi lỗi) và ghép SocialSlide', () => {
    const h = createHarness(800, 600);
    const controller = createGlitchTypeScene(h.container, {
      devicePixelRatio: 2,
      createRenderer: () => h.renderer,
      createCanvas: h.createCanvas,
    });
    controller.setPointerTilt(1, -0.5);
    h.tick(16);
    h.tick(32);
    const { material } = extractPlane(h.captures.at(-1)!.scene);
    const livePointer = (material.uniforms.uPointer?.value as THREE.Vector2).clone();
    expect(livePointer.x).toBeGreaterThan(0);

    expect(controller.renderAtHeroKeyframe(1080, 1080).height).toBe(1080);
    expect(controller.renderAtHeroKeyframe(1080, 1350).height).toBe(1350);
    expect(h.captures.at(-1)!.uPointer).toEqual([0, 0]);
    expect(h.captures.at(-1)!.cameraPosition).toEqual(GLITCH_TYPE_HERO_KEYFRAME.cameraPosition);
    expect((material.uniforms.uPointer?.value as THREE.Vector2).toArray()).toEqual(livePointer.toArray());
    expect(h.renderer.setSize).toHaveBeenLastCalledWith(800, 600, false);
    expect(() => controller.renderAtHeroKeyframe(0, 1080)).toThrow(RangeError);
    expect(() => controller.renderAtHeroKeyframe(8193, 1080)).toThrow(RangeError);

    vi.mocked(h.renderer.render).mockImplementationOnce(() => {
      throw new Error('Lỗi kết xuất giả lập');
    });
    expect(() => controller.renderAtHeroKeyframe(1080, 1350)).toThrow('Lỗi kết xuất giả lập');
    expect((material.uniforms.uPointer?.value as THREE.Vector2).toArray()).toEqual(livePointer.toArray());
    expect(h.renderer.getPixelRatio()).toBe(2);
    expect(h.renderer.setSize).toHaveBeenLastCalledWith(800, 600, false);

    const slide = composeSocialSlideCanvas({
      controller,
      aspectRatio: SOCIAL_ASPECT_RATIO.PORTRAIT,
      baseParameters: { statement: 'SLIDE EXPORT HERO', accentColor: '#4ADE80' },
      createCanvas: h.createCanvas,
    });
    expect(slide.width).toBe(1080);
    expect(slide.height).toBe(1350);
    expect(controller.getParams().statement).toBe(DEFAULT_GLITCH_TYPE_PARAMS.statement);
    controller.dispose();
    expect(h.renderer.dispose).toHaveBeenCalledTimes(1);
    expect(h.rendererDom.remove).toHaveBeenCalledTimes(1);
  });
});
