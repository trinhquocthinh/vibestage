import { describe, expect, it, vi } from 'vitest';
import type {
  Canvas2dContextLike,
  CanvasSurfaceLike,
  SceneContainerLike,
  WebGLRendererLike,
} from '../types/sceneEngineTypes.js';
import { createWebGLContextManager } from '../webgl/webGLContextManager.js';
import { mountPresetScene } from './mountPresetScene.js';
import {
  auditBatch1PresetCatalog,
  BATCH1_SCENE_PRESETS,
  filterVerifiedActivePresets,
  isApprovedCommercialLicenseSource,
} from './registry.js';

function createFakeCanvas(width = 1080, height = 1350) {
  const grad = () => ({ addColorStop: vi.fn() });
  const drawImage = vi.fn();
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
    closePath: vi.fn(),
    measureText: vi.fn((t: string) => ({ width: t.length * 16 })),
    fillText: vi.fn(),
    drawImage,
  };
  const canvas: CanvasSurfaceLike = { width, height, getContext: vi.fn(() => ctx), remove: vi.fn() };
  return { canvas, drawImage };
}

function createMockRenderer(): WebGLRendererLike {
  const domElement = createFakeCanvas().canvas;
  let pixelRatio = 1;
  return {
    domElement,
    setPixelRatio: vi.fn((v: number) => void (pixelRatio = v)),
    getPixelRatio: vi.fn(() => pixelRatio),
    setSize: vi.fn((w: number, h: number) => {
      domElement.width = Math.round(w * pixelRatio);
      domElement.height = Math.round(h * pixelRatio);
    }),
    setAnimationLoop: vi.fn(),
    render: vi.fn(),
    dispose: vi.fn(),
    forceContextLoss: vi.fn(),
  };
}

describe('Batch 1 Preset Registry & License / HeroKeyframe Audit (F-01, BR-004, TC-001, TC-002, TC-045)', () => {
  it('TC-001 & F-01: registry BATCH1_SCENE_PRESETS có đủ 8 mẫu (5 free, 3 pro) và kiểm định sạch 100%', () => {
    expect(BATCH1_SCENE_PRESETS).toHaveLength(8);
    expect(new Set(BATCH1_SCENE_PRESETS.map((p) => p.id)).size).toBe(8);
    expect(new Set(BATCH1_SCENE_PRESETS.map((p) => p.slug)).size).toBe(8);
    expect(BATCH1_SCENE_PRESETS.filter((p) => p.tier === 'free').map((p) => p.id)).toEqual([
      'preset_3d_tilt',
      'preset_glitch_type',
      'preset_polaroid_film',
      'preset_win95_card',
      'preset_variable_font',
    ]);
    expect(BATCH1_SCENE_PRESETS.filter((p) => p.tier === 'pro').map((p) => p.id)).toEqual([
      'preset_cube_showcase',
      'preset_conway_life',
      'preset_flip_card',
    ]);
    expect(auditBatch1PresetCatalog(BATCH1_SCENE_PRESETS)).toEqual({
      ok: true,
      total: 8,
      freeCount: 5,
      proCount: 3,
      issues: [],
    });
  });

  it('TC-002 & BR-004: chặn mẫu chưa xác thực bản quyền, giấy phép đóng hoặc ngừng cung cấp', () => {
    expect(isApprovedCommercialLicenseSource('MIT — VibeStage Original')).toBe(true);
    expect(isApprovedCommercialLicenseSource('SIL OFL 1.1')).toBe(true);
    expect(isApprovedCommercialLicenseSource('Proprietary Commercial Restricted')).toBe(false);

    const first = BATCH1_SCENE_PRESETS[0]!;
    const second = BATCH1_SCENE_PRESETS[1]!;
    const third = BATCH1_SCENE_PRESETS[2]!;
    const candidates = [
      ...BATCH1_SCENE_PRESETS,
      { ...first, id: 'preset_unverified', slug: 'unverified-sample', licenseVerified: false },
      {
        ...second,
        id: 'preset_proprietary',
        slug: 'proprietary-sample',
        licenseSource: 'Proprietary Commercial Restricted',
      },
      { ...third, id: 'preset_old', slug: 'deprecated-sample', status: 'deprecated' as const },
    ];
    const filtered = filterVerifiedActivePresets(candidates);
    expect(filtered).toHaveLength(8);
    expect(filtered.some((p) => p.id === 'preset_unverified' || p.id === 'preset_proprietary')).toBe(false);
  });

  it('TC-045 & NFR-2: cả 8 mẫu đều đạt 3..5 nhóm tham số, render HeroKeyframe 1:1 & 4:5 sắc nét và activeContextCount <= 1', () => {
    const container: SceneContainerLike = { clientWidth: 800, clientHeight: 600, appendChild: vi.fn() };
    const renderer = createMockRenderer();
    const manager = createWebGLContextManager({ createRenderer: () => renderer });

    for (const preset of BATCH1_SCENE_PRESETS) {
      expect(preset.parameterGroups.length).toBeGreaterThanOrEqual(3);
      expect(preset.parameterGroups.length).toBeLessThanOrEqual(5);

      const snapshots: Array<{ canvas: CanvasSurfaceLike; drawImage: ReturnType<typeof vi.fn> }> = [];
      const lease = manager.acquire({
        presetId: preset.id,
        mount: ({ renderer: r }) =>
          mountPresetScene(preset.id, container, {
            renderer: r,
            keepRendererAliveOnDispose: true,
            createCanvas: () => {
              const s = createFakeCanvas();
              snapshots.push(s);
              return s.canvas;
            },
          }),
      });
      const ctrl = lease.controller;
      const s1 = ctrl.renderAtHeroKeyframe(1080, 1080);
      const s45 = ctrl.renderAtHeroKeyframe(1080, 1350);
      expect([s1.width, s1.height]).toEqual([1080, 1080]);
      expect([s45.width, s45.height]).toEqual([1080, 1350]);
      expect(snapshots.at(-1)!.drawImage).toHaveBeenCalledWith(renderer.domElement, 0, 0, 1080, 1350);
      expect(manager.getMetrics().activeContextCount).toBe(1);
    }

    manager.dispose();
    expect(manager.getMetrics().activeContextCount).toBe(0);
  });
});
