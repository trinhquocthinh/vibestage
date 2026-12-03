import type { PublicStageBlockDto } from '@vibestage/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStageWebglTileAdapter } from './stageWebglTileAdapter.js';

type InjectedRuntime = Awaited<
  ReturnType<NonNullable<NonNullable<Parameters<typeof createStageWebglTileAdapter>[0]>['loadRuntime']>>
>;

const SAMPLE_BLOCK: PublicStageBlockDto = {
  id: 'blk-1',
  sceneId: 'scene-1',
  title: 'Glass Card',
  presetId: 'preset_3d_tilt',
  presetSlug: '3d-tilt-card',
  presetTier: 'free',
  schemaVersion: 1,
  parameters: { title: 'Glass Card' },
  allowRemix: true,
  gridSpan: '2x1',
  orderIndex: 0,
  targetUrl: null,
  posterUrl: '/media/posters/minh-1.png',
  posterWidth: 1080,
  posterHeight: 1350,
};

function createFakeRuntime(activeContextCount = 0) {
  const acquire = vi.fn();
  const dispose = vi.fn();
  const getMetrics = vi.fn(() => ({ activeContextCount }));
  const runtime = {
    engine: {
      mountPresetScene: vi.fn(),
      createTiltController: vi.fn(),
      createWebGLContextManager: vi.fn(),
    },
    contextManager: { acquire, dispose, getMetrics },
  } as unknown as InjectedRuntime;
  return { runtime, acquire, dispose, getMetrics };
}

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe('createStageWebglTileAdapter (BR-030, chống rò rỉ WebGL khi hủy lúc dynamic import đang bay)', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { WebGLRenderingContext: function WebGLRenderingContext() {} });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it('trả null và không gọi acquire() khi tile bị hủy (isCancelled=true) trước lúc runtime tải xong', async () => {
    const deferred = createDeferred<InjectedRuntime>();
    const { runtime, acquire } = createFakeRuntime();
    const adapter = createStageWebglTileAdapter({ loadRuntime: () => deferred.promise });
    let cancelled = false;
    const onContextLost = vi.fn();
    const container = { isConnected: true } as unknown as HTMLElement;

    const pending = adapter.mountTile({
      block: SAMPLE_BLOCK,
      container,
      onEvicted: vi.fn(),
      onContextLost,
      isCancelled: () => cancelled,
    });
    cancelled = true;
    deferred.resolve(runtime);

    const handle = await pending;
    expect(handle).toBeNull();
    expect(acquire).not.toHaveBeenCalled();
    expect(onContextLost).not.toHaveBeenCalled();
  });

  it('trả null và không gọi acquire() khi disposeAll() được gọi lúc runtime đang tải dở', async () => {
    const deferred = createDeferred<InjectedRuntime>();
    const { runtime, acquire } = createFakeRuntime();
    const adapter = createStageWebglTileAdapter({ loadRuntime: () => deferred.promise });
    const onContextLost = vi.fn();
    const container = { isConnected: true } as unknown as HTMLElement;

    const pending = adapter.mountTile({
      block: SAMPLE_BLOCK,
      container,
      onEvicted: vi.fn(),
      onContextLost,
      isCancelled: () => false,
    });
    adapter.disposeAll();
    deferred.resolve(runtime);

    const handle = await pending;
    expect(handle).toBeNull();
    expect(acquire).not.toHaveBeenCalled();
    expect(onContextLost).not.toHaveBeenCalled();
  });

  it('trả null và không gọi acquire() khi container đã rời khỏi DOM (isConnected=false)', async () => {
    const { runtime, acquire } = createFakeRuntime();
    const adapter = createStageWebglTileAdapter({ loadRuntime: async () => runtime });
    const onContextLost = vi.fn();
    const disconnected = { isConnected: false } as unknown as HTMLElement;

    const handle = await adapter.mountTile({
      block: SAMPLE_BLOCK,
      container: disconnected,
      onEvicted: vi.fn(),
      onContextLost,
      isCancelled: () => false,
    });

    expect(handle).toBeNull();
    expect(acquire).not.toHaveBeenCalled();
    expect(onContextLost).not.toHaveBeenCalled();
  });

  it('không gọi loadRuntime khi thiếu WebGLRenderingContext và khóa webglDisabled toàn trang sau lỗi init đầu tiên', async () => {
    vi.stubGlobal('window', {});
    const loadRuntimeMissing = vi.fn();
    const adapterMissing = createStageWebglTileAdapter({ loadRuntime: loadRuntimeMissing });
    const onLostMissing = vi.fn();
    const container = { isConnected: true } as unknown as HTMLElement;

    expect(
      await adapterMissing.mountTile({
        block: SAMPLE_BLOCK,
        container,
        onEvicted: vi.fn(),
        onContextLost: onLostMissing,
      }),
    ).toBeNull();
    expect(loadRuntimeMissing).not.toHaveBeenCalled();
    expect(adapterMissing.isUnavailable?.()).toBe(true);
    expect(onLostMissing).toHaveBeenCalledTimes(1);

    vi.stubGlobal('window', { WebGLRenderingContext: function WebGLRenderingContext() {} });
    const loadRuntimeCrash = vi.fn(async () => {
      throw new Error('WebGL init blocked by WebView');
    });
    const adapterCrash = createStageWebglTileAdapter({ loadRuntime: loadRuntimeCrash });
    const onLostCrash = vi.fn();
    await adapterCrash.mountTile({
      block: SAMPLE_BLOCK,
      container,
      onEvicted: vi.fn(),
      onContextLost: onLostCrash,
    });
    await adapterCrash.mountTile({
      block: { ...SAMPLE_BLOCK, id: 'blk-2', sceneId: 'scene-2' },
      container,
      onEvicted: vi.fn(),
      onContextLost: onLostCrash,
    });
    expect(loadRuntimeCrash).toHaveBeenCalledTimes(1);
    expect(adapterCrash.isUnavailable?.()).toBe(true);
  });

  it('không khóa webglDisabled khi import bị hủy giữa chừng hoặc khi chỉ 1 preset lỗi trên context còn sống', async () => {
    const container = { isConnected: true } as unknown as HTMLElement;
    let cancelled = false;
    let rejectDeferred!: (err: Error) => void;
    const abortedPromise = new Promise<InjectedRuntime>((_res, rej) => {
      rejectDeferred = rej;
    });
    const abortedAdapter = createStageWebglTileAdapter({ loadRuntime: () => abortedPromise });
    const onLostAborted = vi.fn();
    const pending = abortedAdapter.mountTile({
      block: SAMPLE_BLOCK,
      container,
      onEvicted: vi.fn(),
      onContextLost: onLostAborted,
      isCancelled: () => cancelled,
    });
    cancelled = true;
    rejectDeferred(new Error('chunk aborted'));
    expect(await pending).toBeNull();
    expect(onLostAborted).not.toHaveBeenCalled();
    expect(abortedAdapter.isUnavailable?.()).toBe(false);

    // Khi sharedRenderer đang sống (activeContextCount = 1) nhưng 1 preset lỗi -> chỉ báo onContextLost, không khóa toàn SPA.
    const { runtime, acquire } = createFakeRuntime(1);
    acquire.mockImplementationOnce(() => {
      throw new Error('single preset shader error');
    });
    const presetErrAdapter = createStageWebglTileAdapter({ loadRuntime: async () => runtime });
    const onLostPreset = vi.fn();
    expect(
      await presetErrAdapter.mountTile({
        block: SAMPLE_BLOCK,
        container,
        onEvicted: vi.fn(),
        onContextLost: onLostPreset,
      }),
    ).toBeNull();
    expect(onLostPreset).toHaveBeenCalledTimes(1);
    expect(presetErrAdapter.isUnavailable?.()).toBe(false);
  });
});
