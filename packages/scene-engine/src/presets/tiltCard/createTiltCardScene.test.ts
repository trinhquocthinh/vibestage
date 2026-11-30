import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type {
  Canvas2dContextLike,
  CanvasSurfaceLike,
  SceneContainerLike,
  WebGLRendererLike,
} from '../../types/sceneEngineTypes.js';
import { createTiltCardScene } from './createTiltCardScene.js';
import {
  DEFAULT_TILT_CARD_PARAMS,
  TILT_CARD_HERO_KEYFRAME,
  TILT_CARD_PRESET_ID,
  TILT_CARD_SCHEMA_VERSION,
  TILT_CARD_SLUG,
} from './tiltCardPreset.js';

interface RenderCapture {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  cardRotation: [number, number, number];
  uTime: number;
  cameraPosition: [number, number, number];
  cameraFov: number;
  cameraAspect: number;
}

function createFakeCanvas() {
  const grad = () => ({ addColorStop: vi.fn() });
  const ctx: Canvas2dContextLike = {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    font: '',
    textBaseline: 'alphabetic',
    createLinearGradient: vi.fn(grad),
    createRadialGradient: vi.fn(grad),
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    measureText: vi.fn((text: string) => ({ width: text.length * 10 })),
    fillText: vi.fn(),
    drawImage: vi.fn(),
  };
  const remove = vi.fn();
  const canvas: CanvasSurfaceLike = {
    width: 0,
    height: 0,
    style: { width: '', height: '', display: '' },
    getContext: vi.fn(() => ctx),
    remove,
  };
  return { canvas, remove };
}

function extractShaderState(scene: THREE.Scene) {
  const cardGroup = scene.children.find((c): c is THREE.Group => c instanceof THREE.Group);
  const frontMesh = cardGroup?.children.find(
    (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.material instanceof THREE.ShaderMaterial,
  );
  if (!cardGroup || !frontMesh || !(frontMesh.material instanceof THREE.ShaderMaterial)) {
    throw new Error('Không tìm thấy cardGroup hoặc frontMesh dùng ShaderMaterial.');
  }
  return { cardGroup, frontMaterial: frontMesh.material };
}

function createHarness(initialWidth = 640, initialHeight = 480) {
  const rendererDom = createFakeCanvas();
  let pixelRatio = 1;
  let loopCallback: ((time?: number) => void) | null = null;
  const captures: RenderCapture[] = [];
  const renderer: WebGLRendererLike = {
    domElement: rendererDom.canvas,
    setPixelRatio: vi.fn((value: number) => void (pixelRatio = value)),
    getPixelRatio: vi.fn(() => pixelRatio),
    setSize: vi.fn((w: number, h: number) => {
      rendererDom.canvas.width = Math.round(w * pixelRatio);
      rendererDom.canvas.height = Math.round(h * pixelRatio);
    }),
    setAnimationLoop: vi.fn((cb: ((time?: number) => void) | null) => void (loopCallback = cb)),
    render: vi.fn((sceneObj: THREE.Object3D, camObj: THREE.Camera) => {
      const scene = sceneObj as THREE.Scene;
      const camera = camObj as THREE.PerspectiveCamera;
      const { cardGroup, frontMaterial } = extractShaderState(scene);
      captures.push({
        scene,
        camera,
        cardRotation: [cardGroup.rotation.x, cardGroup.rotation.y, cardGroup.rotation.z],
        uTime: frontMaterial.uniforms.uTime?.value as number,
        cameraPosition: [camera.position.x, camera.position.y, camera.position.z],
        cameraFov: camera.fov,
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

describe('createTiltCardScene', () => {
  it('khởi tạo cảnh 3D Tilt Card, gắn canvas vào container và giới hạn DPR tối đa 2', () => {
    const h = createHarness(800, 600);
    const controller = createTiltCardScene(h.container, {
      devicePixelRatio: 3,
      createRenderer: () => h.renderer,
      createCanvas: h.createCanvas,
    });

    expect(controller.presetId).toBe(TILT_CARD_PRESET_ID);
    expect(controller.slug).toBe(TILT_CARD_SLUG);
    expect(controller.schemaVersion).toBe(TILT_CARD_SCHEMA_VERSION);
    expect(controller.defaultParams).toEqual(DEFAULT_TILT_CARD_PARAMS);
    expect(controller.heroKeyframe).toEqual(TILT_CARD_HERO_KEYFRAME);
    expect(controller.getParams()).toEqual(DEFAULT_TILT_CARD_PARAMS);
    expect(h.renderer.setPixelRatio).toHaveBeenCalledWith(2);
    expect(h.renderer.setSize).toHaveBeenCalledWith(800, 600, false);
    expect(h.container.appendChild).toHaveBeenCalledWith(h.renderer.domElement);
    controller.dispose();
  });

  it('cập nhật tham số hợp lệ làm mới texture/uniform và bỏ qua bản vá sai miền', () => {
    const h = createHarness();
    const controller = createTiltCardScene(h.container, {
      createRenderer: () => h.renderer,
      createCanvas: h.createCanvas,
    });

    h.tick(16);
    const { frontMaterial } = extractShaderState(h.captures[0]!.scene);
    const texture = frontMaterial.uniforms.uCardTexture?.value as THREE.Texture;
    const versionBefore = texture.version;

    const okUpdate = controller.updateParams({
      headline: 'Updated Studio Card',
      accentColor: '#22D3EE',
      lightIntensity: 1.3,
    });
    expect(okUpdate.ok).toBe(true);
    expect(texture.version).toBeGreaterThan(versionBefore);
    expect(frontMaterial.uniforms.uLightIntensity?.value).toBe(1.3);
    expect((frontMaterial.uniforms.uAccentColor?.value as THREE.Color).getHexString().toUpperCase()).toBe(
      '22D3EE',
    );

    const badUpdate = controller.updateParams({ accentColor: 'bad-hex', lightIntensity: 99 });
    expect(badUpdate.ok).toBe(false);
    expect(controller.getParams().accentColor).toBe('#22D3EE');
    expect(frontMaterial.uniforms.uLightIntensity?.value).toBe(1.3);
    controller.dispose();
  });

  it('kẹp góc nghiêng con trỏ [-1..1], xử lý resize và chế độ giảm chuyển động', () => {
    const h = createHarness(640, 480);
    const controller = createTiltCardScene(h.container, {
      createRenderer: () => h.renderer,
      createCanvas: h.createCanvas,
    });

    controller.setPointerTilt(5, -5);
    h.tick(100);
    h.tick(116);
    const liveFrame = h.captures.at(-1)!;
    expect(liveFrame.cardRotation[1]).not.toBe(0);
    expect(Math.abs(liveFrame.cardRotation[2])).toBeLessThanOrEqual(0.05);

    controller.resize(0, 500);
    controller.resize(1200, 600);
    controller.setReducedMotion(true);
    h.tick(500);

    const reducedFrame = h.captures.at(-1)!;
    expect(reducedFrame.cameraAspect).toBeCloseTo(2, 5);
    expect(reducedFrame.uTime).toBe(TILT_CARD_HERO_KEYFRAME.presetPose?.elapsedSec);
    expect(reducedFrame.cardRotation).toEqual([
      TILT_CARD_HERO_KEYFRAME.presetPose?.pitchRad,
      TILT_CARD_HERO_KEYFRAME.presetPose?.yawRad,
      TILT_CARD_HERO_KEYFRAME.presetPose?.rollRad,
    ]);
    controller.dispose();
  });

  it('chụp renderAtHeroKeyframe(1080, 1350) đúng tư thế HeroKeyframe rồi khôi phục camera/viewport và dispose sạch', () => {
    const h = createHarness(800, 600);
    const controller = createTiltCardScene(h.container, {
      devicePixelRatio: 2,
      createRenderer: () => h.renderer,
      createCanvas: h.createCanvas,
    });

    h.tick(16);
    const camera = h.captures.at(-1)!.camera;
    camera.position.set(1.5, 0.5, 7);
    camera.fov = 50;
    camera.updateProjectionMatrix();

    const snapshot = controller.renderAtHeroKeyframe(1080, 1350);
    const heroCapture = h.captures.at(-1)!;

    expect(snapshot.width).toBe(1080);
    expect(snapshot.height).toBe(1350);
    expect(heroCapture.cameraPosition).toEqual(TILT_CARD_HERO_KEYFRAME.cameraPosition);
    expect(heroCapture.cameraFov).toBe(TILT_CARD_HERO_KEYFRAME.fovDeg);
    expect(heroCapture.cameraAspect).toBeCloseTo(1080 / 1350, 5);
    expect(heroCapture.cardRotation).toEqual([
      TILT_CARD_HERO_KEYFRAME.presetPose?.pitchRad,
      TILT_CARD_HERO_KEYFRAME.presetPose?.yawRad,
      TILT_CARD_HERO_KEYFRAME.presetPose?.rollRad,
    ]);

    expect(camera.position.toArray()).toEqual([1.5, 0.5, 7]);
    expect(camera.fov).toBe(50);
    expect(camera.aspect).toBeCloseTo(800 / 600, 5);
    expect(h.renderer.getPixelRatio()).toBe(2);
    expect(h.renderer.setSize).toHaveBeenLastCalledWith(800, 600, false);
    const squareSnapshot = controller.renderAtHeroKeyframe(1080, 1080);
    expect(squareSnapshot.width).toBe(1080);
    expect(squareSnapshot.height).toBe(1080);
    expect(() => controller.renderAtHeroKeyframe(0, 1350)).toThrow(RangeError);
    expect(() => controller.renderAtHeroKeyframe(9000, 1080)).toThrow(RangeError);

    controller.setPointerTilt(Number.NaN, 0);
    controller.resize(Number.NaN, 500);
    controller.dispose();
    controller.dispose();
    expect(h.renderer.setAnimationLoop).toHaveBeenLastCalledWith(null);
    expect(h.renderer.dispose).toHaveBeenCalledTimes(1);
    expect(h.renderer.forceContextLoss).toHaveBeenCalledTimes(1);
    expect(h.rendererDom.remove).toHaveBeenCalledTimes(1);
  });
});
