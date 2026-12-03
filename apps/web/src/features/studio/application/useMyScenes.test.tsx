import type { MyStageProfileSceneItem, SceneDto } from '@vibestage/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StudioApiError, type StudioApiPort } from './ports/studioApiPort.js';

const { hookHarness } = vi.hoisted(() => {
  const states: unknown[] = [];
  const refs: { current: unknown }[] = [];
  let cursor = { state: 0, ref: 0 };

  return {
    hookHarness: {
      reset() {
        states.length = 0;
        refs.length = 0;
        cursor = { state: 0, ref: 0 };
      },
      render<T>(run: () => T): T {
        cursor = { state: 0, ref: 0 };
        return run();
      },
      useState<T>(init: T | (() => T)): [T, (next: T | ((prev: T) => T)) => void] {
        const idx = cursor.state++;
        if (!(idx in states)) states[idx] = typeof init === 'function' ? (init as () => T)() : init;
        const set = (next: T | ((prev: T) => T)) => {
          states[idx] = typeof next === 'function' ? (next as (p: T) => T)(states[idx] as T) : next;
        };
        return [states[idx] as T, set];
      },
      useRef<T>(init: T): { current: T } {
        const idx = cursor.ref++;
        if (!refs[idx]) refs[idx] = { current: init };
        return refs[idx] as { current: T };
      },
      useCallback<T>(fn: T): T {
        return fn;
      },
      useMemo<T>(fn: () => T): T {
        return fn();
      },
    },
  };
});

vi.mock('react', () => ({
  useState: hookHarness.useState,
  useRef: hookHarness.useRef,
  useCallback: hookHarness.useCallback,
  useMemo: hookHarness.useMemo,
}));

import { useMyScenes } from './useMyScenes.js';

const INITIAL_SCENES: readonly MyStageProfileSceneItem[] = [
  {
    sceneId: 'scn_1',
    title: '3D Glass Tilt Card',
    presetId: 'preset_3d_tilt',
    status: 'published',
    remixCount: 5,
    posterUrl: '/media/posters/scn_1/p1.webp',
  },
  {
    sceneId: 'scn_2',
    title: 'Polaroid Film Stack',
    presetId: 'preset_polaroid',
    status: 'draft',
    remixCount: 0,
    posterUrl: null,
  },
];

const DRAFT_DTO: SceneDto = {
  id: 'scn_1',
  ownerId: 'usr_1',
  presetId: 'preset_3d_tilt',
  schemaVersion: 1,
  title: '3D Glass Tilt Card',
  parameters: {},
  cornerSignatureMode: 'platform_badge',
  customSignatureHandle: null,
  allowRemix: true,
  status: 'draft',
  remixCount: 5,
  poster: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-02T00:00:00.000Z',
};

function makePort(overrides: Partial<StudioApiPort> = {}): StudioApiPort {
  return {
    listPresets: vi.fn(async () => []),
    getSessionUser: vi.fn(async () => null),
    getSceneById: vi.fn(async () => DRAFT_DTO),
    createDraftScene: vi.fn(async () => DRAFT_DTO),
    publishSceneWithPoster: vi.fn(async () => DRAFT_DTO),
    unpublishScene: vi.fn(async () => DRAFT_DTO),
    ...overrides,
  };
}

describe('useMyScenes (SPEC-006, TC-019)', () => {
  beforeEach(() => hookHarness.reset());

  it('thu hồi cảnh published về draft thành công và cập nhật danh sách cục bộ', async () => {
    const port = makePort();
    const first = hookHarness.render(() => useMyScenes(INITIAL_SCENES, port));
    expect(first.scenes[0]?.status).toBe('published');
    expect(first.pendingSceneId).toBeNull();

    const outcome = await first.unpublishScene('scn_1');
    expect(outcome).toEqual({ ok: true, sceneId: 'scn_1' });
    expect(port.unpublishScene).toHaveBeenCalledWith('scn_1');

    const after = hookHarness.render(() => useMyScenes(INITIAL_SCENES, port));
    expect(after.scenes[0]?.status).toBe('draft');
    expect(after.scenes[1]?.status).toBe('draft');
    expect(after.pendingSceneId).toBeNull();
    expect(after.sceneActionError).toBeNull();
  });

  it('trả redirectPath /login?next=%2Fbuilder khi 401, ghi lỗi 403 ERR_RESOURCE_SUSPENDED và chặn double-click', async () => {
    const unauthPort = makePort({
      unpublishScene: vi.fn(async () =>
        Promise.reject(new StudioApiError('ERR_UNAUTHORIZED', 'Expired', 401)),
      ),
    });
    const res401 = await hookHarness
      .render(() => useMyScenes(INITIAL_SCENES, unauthPort))
      .unpublishScene('scn_1');
    expect(res401).toEqual({ ok: false, redirectPath: '/login?next=%2Fbuilder' });

    hookHarness.reset();
    const suspendedPort = makePort({
      unpublishScene: vi.fn(async () =>
        Promise.reject(new StudioApiError('ERR_RESOURCE_SUSPENDED', 'Scene suspended', 403)),
      ),
    });
    const res403 = await hookHarness
      .render(() => useMyScenes(INITIAL_SCENES, suspendedPort))
      .unpublishScene('scn_1');
    expect(res403.ok).toBe(false);
    const after403 = hookHarness.render(() => useMyScenes(INITIAL_SCENES, suspendedPort));
    expect(after403.sceneActionError).toContain('ERR_RESOURCE_SUSPENDED');

    hookHarness.reset();
    let finish: ((dto: SceneDto) => void) | undefined;
    const slowPort = makePort({
      unpublishScene: vi.fn(
        () =>
          new Promise<SceneDto>((resolve) => {
            finish = resolve;
          }),
      ),
    });
    const hook = hookHarness.render(() => useMyScenes(INITIAL_SCENES, slowPort));
    const firstCall = hook.unpublishScene('scn_1');
    const secondCall = await hook.unpublishScene('scn_1');
    expect(secondCall).toEqual({ ok: false });
    expect(slowPort.unpublishScene).toHaveBeenCalledTimes(1);
    finish?.(DRAFT_DTO);
    await firstCall;
  });

  it('không để statusOverrides cũ đè lên initialScenes khi tham chiếu danh sách được nạp mới hoặc request đang bay hoàn tất sau reload', async () => {
    const port = makePort();
    const first = hookHarness.render(() => useMyScenes(INITIAL_SCENES, port));
    await first.unpublishScene('scn_1');
    expect(hookHarness.render(() => useMyScenes(INITIAL_SCENES, port)).scenes[0]?.status).toBe('draft');

    const reloadedScenes: readonly MyStageProfileSceneItem[] = INITIAL_SCENES.map((item) => ({ ...item }));
    const afterReload = hookHarness.render(() => useMyScenes(reloadedScenes, port));
    expect(afterReload.scenes[0]?.status).toBe('published');

    hookHarness.reset();
    let finishSlow: ((dto: SceneDto) => void) | undefined;
    const slowPort = makePort({
      unpublishScene: vi.fn(
        () =>
          new Promise<SceneDto>((resolve) => {
            finishSlow = resolve;
          }),
      ),
    });
    const staleHook = hookHarness.render(() => useMyScenes(INITIAL_SCENES, slowPort));
    const inflight = staleHook.unpublishScene('scn_1');
    const freshScenes: readonly MyStageProfileSceneItem[] = INITIAL_SCENES.map((item) => ({ ...item }));
    hookHarness.render(() => useMyScenes(freshScenes, slowPort));
    finishSlow?.(DRAFT_DTO);
    await inflight;
    expect(hookHarness.render(() => useMyScenes(freshScenes, slowPort)).scenes[0]?.status).toBe('published');
  });
});
