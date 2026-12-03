import {
  ERROR_CODE,
  type PublicStageViewDto,
  type RemixPublicSceneResponse,
} from '@vibestage/contracts/public';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PublicStageClientError, type PublicStageApiPort } from './ports/publicStagePort.js';

const { hookHarness, navigateSpy } = vi.hoisted(() => {
  const states: unknown[] = [];
  const refs: { current: unknown }[] = [];
  const effects: { deps: unknown[] | undefined; cleanup: (() => void) | undefined }[] = [];
  let cursor = { state: 0, ref: 0, effect: 0 };

  return {
    navigateSpy: vi.fn(),
    hookHarness: {
      reset() {
        for (const e of effects) e.cleanup?.();
        states.length = 0;
        refs.length = 0;
        effects.length = 0;
        cursor = { state: 0, ref: 0, effect: 0 };
      },
      unmount() {
        for (const e of effects) e.cleanup?.();
        effects.length = 0;
      },
      render<T>(run: () => T): T {
        cursor = { state: 0, ref: 0, effect: 0 };
        return run();
      },
      useState<T>(init: T | (() => T)): [T, (next: T | ((prev: T) => T)) => void] {
        const idx = cursor.state++;
        if (!(idx in states)) states[idx] = typeof init === 'function' ? (init as () => T)() : init;
        return [
          states[idx] as T,
          (next) => {
            states[idx] = typeof next === 'function' ? (next as (p: T) => T)(states[idx] as T) : next;
          },
        ];
      },
      useRef<T>(init: T): { current: T } {
        const idx = cursor.ref++;
        if (!refs[idx]) refs[idx] = { current: init };
        return refs[idx] as { current: T };
      },
      useEffect(fn: () => void | (() => void), deps?: unknown[]) {
        const idx = cursor.effect++;
        const prev = effects[idx];
        const changed = !prev || !deps || !prev.deps || deps.some((d, i) => !Object.is(d, prev.deps?.[i]));
        if (changed) {
          prev?.cleanup?.();
          const cleanup = fn();
          effects[idx] = { deps, cleanup: typeof cleanup === 'function' ? cleanup : undefined };
        }
      },
      useCallback<T>(fn: T): T {
        return fn;
      },
    },
  };
});

vi.mock('react', () => ({
  useState: hookHarness.useState,
  useRef: hookHarness.useRef,
  useEffect: hookHarness.useEffect,
  useCallback: hookHarness.useCallback,
}));

vi.mock('@web/shared/routing/appRoute.js', () => ({
  navigateToAppRoute: navigateSpy,
}));

import { releaseRemixResumeClaim, saveRemixResumeIntent } from './orchestratePublicStage.js';
import { usePublicStageRemix } from './usePublicStageRemix.js';

const BASE_BLOCK = {
  presetId: 'preset_3d_tilt',
  presetSlug: '3d-tilt-card',
  presetTier: 'free' as const,
  schemaVersion: 1,
  parameters: {},
  gridSpan: '2x1' as const,
  targetUrl: null,
  posterUrl: null,
  posterWidth: null,
  posterHeight: null,
};

const PROFILE: PublicStageViewDto = {
  handle: 'minh-design',
  displayName: 'Minh Tran',
  bio: null,
  showFooterBadge: true,
  ogPosterUrl: null,
  blocks: [
    { ...BASE_BLOCK, id: 'blk_1', sceneId: 'scn_1', title: 'Tilt Card', allowRemix: true, orderIndex: 0 },
    {
      ...BASE_BLOCK,
      id: 'blk_2',
      sceneId: 'scn_locked',
      title: 'Locked Card',
      allowRemix: false,
      orderIndex: 1,
    },
  ],
};

function makeSuccessResponse(): RemixPublicSceneResponse {
  return {
    requiresProToSave: false,
    remixedSceneDraft: {
      id: 'scn_new_1',
      presetId: 'preset_3d_tilt',
      presetSlug: '3d-tilt-card',
      presetTier: 'free',
      schemaVersion: 1,
      title: 'Tilt Card',
      parameters: {},
      status: 'draft',
    },
  };
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

describe('usePublicStageRemix (SPEC-009, BR-032, TC-059)', () => {
  let store: Map<string, string>;
  let replaceStateSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    hookHarness.reset();
    navigateSpy.mockReset();
    releaseRemixResumeClaim('minh-design', 'scn_1');
    releaseRemixResumeClaim('minh-design', 'scn_locked');
    releaseRemixResumeClaim('minh-design', 'scn_foreign');
    store = new Map<string, string>();
    replaceStateSpy = vi.fn();
    vi.stubGlobal('window', {
      sessionStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
      history: { replaceState: replaceStateSpy },
    });
  });

  afterEach(() => {
    hookHarness.reset();
    vi.unstubAllGlobals();
  });

  it('khóa bấm kép busyRef, lưu intent + chuyển /login khi click gặp 401 và chặn điều hướng sau unmount', async () => {
    let resolvePending!: (v: RemixPublicSceneResponse) => void;
    const slowPort: PublicStageApiPort = {
      getPublicStage: vi.fn(),
      remixPublicScene: vi.fn(
        () =>
          new Promise<RemixPublicSceneResponse>((r) => {
            resolvePending = r;
          }),
      ),
    };

    const hook = hookHarness.render(() => usePublicStageRemix(PROFILE, '', slowPort));
    hook.handleRemixBlock(PROFILE.blocks[0]!);
    hook.handleRemixBlock(PROFILE.blocks[0]!);
    expect(slowPort.remixPublicScene).toHaveBeenCalledTimes(1);

    hookHarness.unmount();
    resolvePending(makeSuccessResponse());
    await flushMicrotasks();
    expect(navigateSpy).not.toHaveBeenCalled();

    hookHarness.reset();
    const guestPort: PublicStageApiPort = {
      getPublicStage: vi.fn(),
      remixPublicScene: vi.fn(async () => {
        throw new PublicStageClientError(ERROR_CODE.ERR_UNAUTHORIZED, 'Login required', 401);
      }),
    };
    const guestHook = hookHarness.render(() => usePublicStageRemix(PROFILE, '', guestPort));
    guestHook.handleRemixBlock(PROFILE.blocks[0]!);
    await flushMicrotasks();
    expect(navigateSpy).toHaveBeenCalledWith('/login?next=%2Fstages%2Fminh-design%3Fremix%3Dscn_1&ref=remix');
    expect(store.size).toBe(1);
  });

  it('chặn confused-deputy (?remix= thiếu intent / allowRemix=false / sai khối), resume hợp lệ 1 lần dưới StrictMode và không lặp 401', async () => {
    const port: PublicStageApiPort = {
      getPublicStage: vi.fn(),
      remixPublicScene: vi.fn(async () => makeSuccessResponse()),
    };

    // Thiếu sessionStorage intent hoặc allowRemix=false hoặc sceneId ngoài profile -> dọn URL và KHÔNG gọi API.
    for (const [query, seedIntentFor] of [
      ['?remix=scn_1', null],
      ['?remix=scn_locked', 'scn_locked'],
      ['?remix=scn_foreign', 'scn_foreign'],
    ] as const) {
      hookHarness.reset();
      if (seedIntentFor) saveRemixResumeIntent('minh-design', seedIntentFor);
      hookHarness.render(() => usePublicStageRemix(PROFILE, query, port));
      await flushMicrotasks();
      expect(replaceStateSpy).toHaveBeenCalledWith(null, '', '/stages/minh-design');
    }
    expect(port.remixPublicScene).not.toHaveBeenCalled();
    expect(navigateSpy).not.toHaveBeenCalled();

    // Có intent hợp lệ + allowRemix=true: chạy đúng 1 lần kể cả StrictMode mount kép và giữ nguyên ?lang=vi khi xóa ?remix=.
    hookHarness.reset();
    replaceStateSpy.mockReset();
    releaseRemixResumeClaim('minh-design', 'scn_1');
    saveRemixResumeIntent('minh-design', 'scn_1');
    hookHarness.render(() => usePublicStageRemix(PROFILE, '?lang=vi&remix=scn_1', port));
    hookHarness.unmount();
    hookHarness.render(() => usePublicStageRemix(PROFILE, '?lang=vi&remix=scn_1', port));
    await flushMicrotasks();
    expect(replaceStateSpy).toHaveBeenCalledWith(null, '', '/stages/minh-design?lang=vi');
    expect(port.remixPublicScene).toHaveBeenCalledTimes(1);
    expect(navigateSpy).toHaveBeenCalledWith('/scenes/scn_new_1');

    // Resume gặp 401: KHÔNG redirect lại /login mà hiện lỗi inline trên khối.
    hookHarness.reset();
    navigateSpy.mockReset();
    releaseRemixResumeClaim('minh-design', 'scn_1');
    saveRemixResumeIntent('minh-design', 'scn_1');
    const unauthPort: PublicStageApiPort = {
      getPublicStage: vi.fn(),
      remixPublicScene: vi.fn(async () => {
        throw new PublicStageClientError(ERROR_CODE.ERR_UNAUTHORIZED, 'Expired', 401);
      }),
    };
    hookHarness.render(() => usePublicStageRemix(PROFILE, '?remix=scn_1', unauthPort));
    await flushMicrotasks();
    const afterErr = hookHarness.render(() => usePublicStageRemix(PROFILE, '', unauthPort));
    expect(navigateSpy).not.toHaveBeenCalled();
    expect(afterErr.remixErrors.scn_1).toContain(ERROR_CODE.ERR_UNAUTHORIZED);
    expect(afterErr.remixingSceneId).toBeNull();
  });
});
