import { describe, expect, it, vi } from 'vitest';
import type { CanvasSurfaceLike, WebGLRendererLike } from '../types/sceneEngineTypes.js';
import {
  createWebGLContextManager,
  MAX_ACTIVE_WEBGL_CONTEXTS,
  type WebGLContextLostEvent,
  type WebGLEvictionReason,
} from './webGLContextManager.js';

function createFakeRenderer() {
  const listeners = new Map<string, Set<(event: Event) => void>>();
  const removeDom = vi.fn();
  const renderListsDispose = vi.fn();
  const domElement: CanvasSurfaceLike = {
    width: 640,
    height: 480,
    getContext: () => null,
    remove: removeDom,
    addEventListener: vi.fn((type, listener) => {
      const bucket = listeners.get(type) ?? new Set<(event: Event) => void>();
      bucket.add(listener);
      listeners.set(type, bucket);
    }),
    removeEventListener: vi.fn((type, listener) => {
      listeners.get(type)?.delete(listener);
    }),
  };
  const renderer: WebGLRendererLike = {
    domElement,
    setPixelRatio: vi.fn(),
    getPixelRatio: vi.fn(() => 1),
    setSize: vi.fn(),
    setAnimationLoop: vi.fn(),
    render: vi.fn(),
    dispose: vi.fn(),
    forceContextLoss: vi.fn(),
    renderLists: { dispose: renderListsDispose },
  };
  return {
    renderer,
    removeDom,
    renderListsDispose,
    dispatchContextLost() {
      const preventDefault = vi.fn();
      const event = { type: 'webglcontextlost', preventDefault } as unknown as Event;
      for (const listener of [...(listeners.get('webglcontextlost') ?? [])]) listener(event);
      return { event, preventDefault };
    },
    listenerCount: (type: string) => listeners.get(type)?.size ?? 0,
  };
}

describe('WebGLContextManager (NFR-2 / TR-1 / TC-025 / TC-055)', () => {
  it('khởi tạo lười không cấp WebGL context trước khi acquire (đảm bảo TC-025 reduced-motion = 0 context)', () => {
    const createRenderer = vi.fn(() => createFakeRenderer().renderer);
    const manager = createWebGLContextManager({ createRenderer });

    expect(MAX_ACTIVE_WEBGL_CONTEXTS).toBe(1);
    expect(createRenderer).not.toHaveBeenCalled();
    expect(manager.getMetrics()).toEqual({
      activeContextCount: 0,
      totalAcquisitions: 0,
      totalEvictions: 0,
      totalContextLosses: 0,
    });
  });

  it('chuyển đổi liên tiếp 20 cảnh chỉ tạo đúng 1 renderer, luôn <= 1 context và dọn sạch 20 controller (NFR-2 / TC-055)', () => {
    const pool = createFakeRenderer();
    const createRenderer = vi.fn(() => pool.renderer);
    const manager = createWebGLContextManager({ createRenderer });
    const disposeSpies: Array<ReturnType<typeof vi.fn>> = [];
    const evictionReasons: WebGLEvictionReason[] = [];
    let latestLease: ReturnType<typeof manager.acquire<{ dispose(): void }>> | null = null;

    for (let i = 1; i <= 20; i += 1) {
      const disposeSpy = vi.fn();
      disposeSpies.push(disposeSpy);
      latestLease = manager.acquire({
        presetId: `preset-${i}`,
        mount: ({ renderer }) => {
          expect(renderer).toBe(pool.renderer);
          return { dispose: disposeSpy };
        },
        onEvicted: (reason) => evictionReasons.push(reason),
      });
      expect(manager.getMetrics().activeContextCount).toBeLessThanOrEqual(MAX_ACTIVE_WEBGL_CONTEXTS);
    }

    expect(createRenderer).toHaveBeenCalledTimes(1);
    expect(evictionReasons).toHaveLength(19);
    expect(evictionReasons.every((reason) => reason === 'preempted')).toBe(true);
    expect(manager.getMetrics()).toEqual({
      activeContextCount: 1,
      totalAcquisitions: 20,
      totalEvictions: 19,
      totalContextLosses: 0,
    });

    latestLease?.release();
    expect(disposeSpies.every((spy) => spy.mock.calls.length === 1)).toBe(true);
    expect(evictionReasons.at(-1)).toBe('released');
  });

  it('giữ tính idempotent và cô lập lease: leaseOld.release() sau preempt không thu hồi leaseNew', () => {
    const pool = createFakeRenderer();
    const manager = createWebGLContextManager({ createRenderer: () => pool.renderer });
    const disposeOld = vi.fn();
    const disposeNew = vi.fn();

    const leaseOld = manager.acquire({ presetId: 'preset-old', mount: () => ({ dispose: disposeOld }) });
    const leaseNew = manager.acquire({ presetId: 'preset-new', mount: () => ({ dispose: disposeNew }) });
    expect(leaseOld.isActive()).toBe(false);
    expect(leaseNew.isActive()).toBe(true);
    expect(disposeOld).toHaveBeenCalledTimes(1);

    leaseOld.release();
    expect(leaseNew.isActive()).toBe(true);
    expect(disposeNew).not.toHaveBeenCalled();

    leaseNew.release();
    leaseNew.release();
    expect(leaseNew.isActive()).toBe(false);
    expect(disposeNew).toHaveBeenCalledTimes(1);
  });

  it('khi mount ném lỗi sẽ dọn loop/renderLists/DOM, không để lại lease ma và giữ renderer ấm cho lần sau', () => {
    const pool = createFakeRenderer();
    const createRenderer = vi.fn(() => pool.renderer);
    const manager = createWebGLContextManager({ createRenderer });

    expect(() =>
      manager.acquire({
        presetId: 'broken-preset',
        mount: () => {
          throw new Error('Shader compile failed');
        },
      }),
    ).toThrow('Shader compile failed');

    expect(pool.renderer.setAnimationLoop).toHaveBeenCalledWith(null);
    expect(pool.renderListsDispose).toHaveBeenCalledTimes(1);
    expect(pool.removeDom).toHaveBeenCalledTimes(1);
    expect(manager.getMetrics()).toEqual({
      activeContextCount: 1,
      totalAcquisitions: 0,
      totalEvictions: 0,
      totalContextLosses: 0,
    });

    const recovered = manager.acquire({
      presetId: 'healthy-preset',
      mount: ({ renderer }) => {
        expect(renderer).toBe(pool.renderer);
        return { dispose: vi.fn() };
      },
    });
    expect(createRenderer).toHaveBeenCalledTimes(1);
    expect(recovered.isActive()).toBe(true);
  });

  it('xử lý webglcontextlost an toàn (TR-1), báo posterFallbackUrl, không gọi forceContextLoss và cấp mới renderer ở lần acquire kế', () => {
    const firstPool = createFakeRenderer();
    const secondPool = createFakeRenderer();
    const createRenderer = vi
      .fn<() => WebGLRendererLike>()
      .mockReturnValueOnce(firstPool.renderer)
      .mockReturnValueOnce(secondPool.renderer);
    const managerLostEvents: WebGLContextLostEvent[] = [];
    const leaseLostEvents: WebGLContextLostEvent[] = [];
    const evicted: WebGLEvictionReason[] = [];
    const manager = createWebGLContextManager({
      createRenderer,
      onContextLost: (event) => managerLostEvents.push(event),
    });

    const throwingDispose = vi.fn(() => {
      throw new Error('Context already lost');
    });
    const lease = manager.acquire({
      presetId: 'tilt-card',
      posterFallbackUrl: 'https://cdn.vibestage.io/posters/tilt-card.webp',
      mount: () => ({ dispose: throwingDispose }),
      onEvicted: (reason) => evicted.push(reason),
      onContextLost: (event) => leaseLostEvents.push(event),
    });

    const { preventDefault } = firstPool.dispatchContextLost();
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(throwingDispose).toHaveBeenCalledTimes(1);
    expect(firstPool.renderer.dispose).toHaveBeenCalledTimes(1);
    expect(firstPool.renderer.forceContextLoss).not.toHaveBeenCalled();
    expect(firstPool.listenerCount('webglcontextlost')).toBe(0);
    expect(lease.isActive()).toBe(false);
    expect(evicted).toEqual(['context_lost']);

    const expectedLost: WebGLContextLostEvent = {
      leaseId: lease.leaseId,
      presetId: 'tilt-card',
      posterFallbackUrl: 'https://cdn.vibestage.io/posters/tilt-card.webp',
    };
    expect(leaseLostEvents).toEqual([expectedLost]);
    expect(managerLostEvents).toEqual([expectedLost]);
    expect(manager.getMetrics()).toEqual({
      activeContextCount: 0,
      totalAcquisitions: 1,
      totalEvictions: 1,
      totalContextLosses: 1,
    });

    const nextLease = manager.acquire({
      presetId: 'tilt-card-recovered',
      mount: ({ renderer }) => {
        expect(renderer).toBe(secondPool.renderer);
        return { dispose: vi.fn() };
      },
    });
    expect(createRenderer).toHaveBeenCalledTimes(2);
    expect(nextLease.isActive()).toBe(true);
    expect(manager.getMetrics().activeContextCount).toBe(1);
  });

  it('releaseCurrent giữ renderer ấm, còn manager.dispose tháo listener, gọi dispose + forceContextLoss và hạ activeContextCount về 0', () => {
    const pool = createFakeRenderer();
    const manager = createWebGLContextManager({ createRenderer: () => pool.renderer });
    const reasons: WebGLEvictionReason[] = [];
    const acquireStub = (presetId: string) =>
      manager.acquire({ presetId, mount: () => ({ dispose: vi.fn() }), onEvicted: (r) => reasons.push(r) });

    const firstLease = acquireStub('scene-a');
    manager.releaseCurrent();
    expect(firstLease.isActive()).toBe(false);
    expect(reasons).toEqual(['released']);
    expect(manager.getMetrics().activeContextCount).toBe(1);
    expect(pool.renderer.dispose).not.toHaveBeenCalled();

    const secondLease = acquireStub('scene-b');
    manager.dispose();
    expect(secondLease.isActive()).toBe(false);
    expect(reasons).toEqual(['released', 'manager_disposed']);
    expect(pool.listenerCount('webglcontextlost')).toBe(0);
    expect(pool.renderer.dispose).toHaveBeenCalledTimes(1);
    expect(pool.renderer.forceContextLoss).toHaveBeenCalledTimes(1);
    expect(manager.getMetrics().activeContextCount).toBe(0);
  });
});
