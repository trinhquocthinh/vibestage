import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type {
  Canvas2dContextLike,
  CanvasSurfaceLike,
  SceneContainerLike,
  WebGLRendererLike,
} from '../../types/sceneEngineTypes.js';
import { createCubeShowcaseScene } from './createCubeShowcaseScene.js';

interface CubeFaceTextures {
  readonly front: THREE.Texture;
  readonly right: THREE.Texture;
  readonly top: THREE.Texture;
  readonly structural: THREE.Texture;
}

function createFakeCanvas(width = 768, height = 768): CanvasSurfaceLike {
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
    measureText: vi.fn((text: string) => ({ width: text.length * 18 })),
    fillText: noop(),
    drawImage: noop(),
  };
  return { width, height, getContext: vi.fn(() => ctx), remove: noop() };
}

function extractCubeFaceTextures(scene: THREE.Scene): CubeFaceTextures {
  const cubeGroup = scene.children.find((child): child is THREE.Group => child instanceof THREE.Group);
  const cubeMesh = cubeGroup?.children.find((child): child is THREE.Mesh => child instanceof THREE.Mesh);
  if (!cubeMesh || !Array.isArray(cubeMesh.material)) {
    throw new Error('Không tìm thấy lưới khối lập phương 6 mặt trong scene.');
  }
  const materials = cubeMesh.material as THREE.ShaderMaterial[];
  const pickTexture = (faceIndex: number): THREE.Texture => {
    const tex = materials[faceIndex]?.uniforms.uFaceTexture?.value;
    if (!(tex instanceof THREE.Texture)) throw new Error(`Thiếu texture cho mặt ${faceIndex}.`);
    return tex;
  };
  // Thứ tự BoxGeometry: 0=+X (right), 1=-X (structural), 2=+Y (top), 4=+Z (front).
  return { right: pickTexture(0), structural: pickTexture(1), top: pickTexture(2), front: pickTexture(4) };
}

function createPerfHarness() {
  const domElement = createFakeCanvas();
  const state: {
    pixelRatio: number;
    loop: ((time?: number) => void) | null;
    lastScene: THREE.Scene | null;
  } = { pixelRatio: 1, loop: null, lastScene: null };

  const renderer: WebGLRendererLike = {
    domElement,
    setPixelRatio: vi.fn((ratio: number) => void (state.pixelRatio = ratio)),
    getPixelRatio: vi.fn(() => state.pixelRatio),
    setSize: vi.fn((w: number, h: number) => {
      domElement.width = Math.round(w * state.pixelRatio);
      domElement.height = Math.round(h * state.pixelRatio);
    }),
    setAnimationLoop: vi.fn((cb: ((time?: number) => void) | null) => void (state.loop = cb)),
    render: vi.fn((sceneObj: THREE.Object3D) => void (state.lastScene = sceneObj as THREE.Scene)),
    dispose: vi.fn(),
    forceContextLoss: vi.fn(),
  };

  const container: SceneContainerLike = { clientWidth: 800, clientHeight: 600, appendChild: vi.fn() };
  const controller = createCubeShowcaseScene(container, {
    devicePixelRatio: 1,
    createRenderer: () => renderer,
    createCanvas: () => createFakeCanvas(),
  });
  state.loop?.(16);
  if (!state.lastScene) throw new Error('Chưa ghi nhận scene từ vòng render đầu tiên.');
  return { controller, textures: extractCubeFaceTextures(state.lastScene) };
}

function snapshotVersions(textures: CubeFaceTextures) {
  return {
    front: textures.front.version,
    right: textures.right.version,
    top: textures.top.version,
    structural: textures.structural.version,
  };
}

describe('createCubeShowcaseScene — tối ưu kết xuất mặt khối (TC-056)', () => {
  it('TC-056: không vẽ lại bất kỳ mặt texture nào khi updateParams nhận giá trị y hệt hiện tại', () => {
    const { controller, textures } = createPerfHarness();
    const before = snapshotVersions(textures);

    const result = controller.updateParams(controller.getParams());
    expect(result.ok).toBe(true);
    expect(snapshotVersions(textures)).toEqual(before);

    controller.dispose();
  });

  it('TC-056: chỉ vẽ lại mặt front khi đổi primaryTitle (BR-021) và vẽ lại cả 4 mặt khi đổi accentColor', () => {
    const { controller, textures } = createPerfHarness();
    const beforeTitle = snapshotVersions(textures);

    expect(controller.updateParams({ primaryTitle: 'SLIDE 02' }).ok).toBe(true);
    const afterTitle = snapshotVersions(textures);
    expect(afterTitle.front).toBeGreaterThan(beforeTitle.front);
    expect(afterTitle.right).toBe(beforeTitle.right);
    expect(afterTitle.top).toBe(beforeTitle.top);
    expect(afterTitle.structural).toBe(beforeTitle.structural);

    expect(controller.updateParams({ secondaryMetric: '99.99% SLA' }).ok).toBe(true);
    const afterMetric = snapshotVersions(textures);
    expect(afterMetric.right).toBeGreaterThan(afterTitle.right);
    expect(afterMetric.front).toBe(afterTitle.front);
    expect(afterMetric.top).toBe(afterTitle.top);

    expect(controller.updateParams({ topBadge: 'RELEASE 05' }).ok).toBe(true);
    const afterBadge = snapshotVersions(textures);
    expect(afterBadge.top).toBeGreaterThan(afterMetric.top);
    expect(afterBadge.front).toBe(afterMetric.front);

    expect(controller.updateParams({ rimGlow: 1.1 }).ok).toBe(true);
    expect(snapshotVersions(textures)).toEqual(afterBadge);

    expect(controller.updateParams({ accentColor: '#22D3EE' }).ok).toBe(true);
    const afterAccent = snapshotVersions(textures);
    expect(afterAccent.front).toBeGreaterThan(afterBadge.front);
    expect(afterAccent.right).toBeGreaterThan(afterBadge.right);
    expect(afterAccent.top).toBeGreaterThan(afterBadge.top);
    expect(afterAccent.structural).toBeGreaterThan(afterBadge.structural);

    controller.dispose();
  });
});
