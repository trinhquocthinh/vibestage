import type { PublicStageBlockDto } from '@vibestage/contracts';
import { describe, expect, it, vi } from 'vitest';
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

function createFakeRuntime() {
  const acquire = vi.fn();
  const dispose = vi.fn();
  const runtime = {
    engine: {
      mountPresetScene: vi.fn(),
      createTiltController: vi.fn(),
      createWebGLContextManager: vi.fn(),
    },
    contextManager: { acquire, dispose },
  } as unknown as InjectedRuntime;
  return { runtime, acquire, dispose };
}

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe('createStageWebglTileAdapter (BR-030, chống rò rỉ WebGL khi hủy lúc dynamic import đang bay)', () => {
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
});
