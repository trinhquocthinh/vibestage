import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PublicStageWebGLPort } from './ports/publicStagePort.js';

const { hookHarness } = vi.hoisted(() => {
  const states: unknown[] = [];
  const refs: { current: unknown }[] = [];
  const effects: { deps: unknown[] | undefined; cleanup: (() => void) | undefined }[] = [];
  let cursor = { state: 0, ref: 0, effect: 0 };
  let stateUpdates = 0;

  return {
    hookHarness: {
      reset() {
        for (const e of effects) e.cleanup?.();
        states.length = 0;
        refs.length = 0;
        effects.length = 0;
        cursor = { state: 0, ref: 0, effect: 0 };
        stateUpdates = 0;
      },
      getStateUpdates() {
        return stateUpdates;
      },
      render<T>(run: () => T): T {
        cursor = { state: 0, ref: 0, effect: 0 };
        return run();
      },
      useState<T>(init: T | (() => T)): [T, (next: T | ((prev: T) => T)) => void] {
        const idx = cursor.state++;
        if (!(idx in states)) states[idx] = typeof init === 'function' ? (init as () => T)() : init;
        const set = (next: T | ((prev: T) => T)) => {
          const prev = states[idx] as T;
          const resolved = typeof next === 'function' ? (next as (p: T) => T)(prev) : next;
          if (!Object.is(prev, resolved)) stateUpdates += 1;
          states[idx] = resolved;
        };
        return [states[idx] as T, set];
      },
      useRef<T>(init: T): { current: T } {
        const idx = cursor.ref++;
        if (!refs[idx]) refs[idx] = { current: init };
        return refs[idx] as { current: T };
      },
      useEffect(fn: () => void | (() => void), deps?: unknown[]) {
        const idx = cursor.effect++;
        const prev = effects[idx];
        const changed =
          !prev ||
          !deps ||
          !prev.deps ||
          deps.length !== prev.deps.length ||
          deps.some((d, i) => !Object.is(d, prev.deps?.[i]));
        if (changed) {
          prev?.cleanup?.();
          const cleanup = fn();
          effects[idx] = { deps, cleanup: typeof cleanup === 'function' ? cleanup : undefined };
        }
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
  useEffect: hookHarness.useEffect,
  useCallback: hookHarness.useCallback,
  useMemo: hookHarness.useMemo,
}));

import { usePublicStageHydration } from './usePublicStageHydration.js';

function createFakeBrowserEnv(initialReducedMotion: boolean, withWebGL = true) {
  let reducedMatches = initialReducedMotion;
  const mediaListeners = new Set<(event: { matches: boolean }) => void>();
  let ioCallback: ((entries: readonly { target: Element; intersectionRatio: number }[]) => void) | null =
    null;
  const observed = new Set<Element>();
  const disconnect = vi.fn(() => observed.clear());

  class FakeIntersectionObserver {
    constructor(cb: (entries: readonly { target: Element; intersectionRatio: number }[]) => void) {
      ioCallback = cb;
    }
    observe(el: Element) {
      observed.add(el);
    }
    unobserve(el: Element) {
      observed.delete(el);
    }
    disconnect() {
      disconnect();
    }
  }

  const windowListeners = new Map<string, Set<() => void>>();
  const fakeWindow = {
    ...(withWebGL ? { WebGLRenderingContext: function WebGLRenderingContext() {} } : {}),
    matchMedia: vi.fn(() => ({
      get matches() {
        return reducedMatches;
      },
      addEventListener: (_type: string, fn: (event: { matches: boolean }) => void) => mediaListeners.add(fn),
      removeEventListener: (_type: string, fn: (event: { matches: boolean }) => void) =>
        mediaListeners.delete(fn),
    })),
    addEventListener: (type: string, fn: () => void) => {
      const set = windowListeners.get(type) ?? new Set<() => void>();
      set.add(fn);
      windowListeners.set(type, set);
    },
    removeEventListener: (type: string, fn: () => void) => {
      windowListeners.get(type)?.delete(fn);
    },
  };

  vi.stubGlobal('window', fakeWindow);
  vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);

  return {
    disconnect,
    triggerIntersection(entries: readonly { target: Element; intersectionRatio: number }[]) {
      ioCallback?.(entries);
    },
    triggerUserGesture(type = 'scroll') {
      for (const fn of [...(windowListeners.get(type) ?? [])]) fn();
    },
    setReducedMotion(next: boolean) {
      reducedMatches = next;
      for (const listener of mediaListeners) listener({ matches: next });
    },
  };
}

describe('usePublicStageHydration (SPEC-008, BR-030, TC-024, TC-025)', () => {
  beforeEach(() => hookHarness.reset());
  afterEach(() => {
    hookHarness.reset();
    vi.unstubAllGlobals();
  });

  it('tắt hoàn toàn WebGL khi prefers-reduced-motion=reduce và gọi disposeAll() (TC-025)', () => {
    const env = createFakeBrowserEnv(true);
    const webglPort: PublicStageWebGLPort = { mountTile: vi.fn(async () => null), disposeAll: vi.fn() };
    const el1 = {} as HTMLElement;

    const first = hookHarness.render(() => usePublicStageHydration(['b1', 'b2'], webglPort));
    first.registerTileRef('b1', el1);
    env.triggerIntersection([{ target: el1, intersectionRatio: 0.95 }]);

    const after = hookHarness.render(() => usePublicStageHydration(['b1', 'b2'], webglPort));
    expect(after.prefersReducedMotion).toBe(true);
    expect(after.activeBlockId).toBeNull();
    expect(webglPort.disposeAll).toHaveBeenCalled();
  });

  it('chọn đúng 1 khối active khi cuộn/hover, rơi về khối dự phòng khi contextLost và thu hồi khi đổi reduced-motion hoặc unmount (TC-024)', () => {
    const env = createFakeBrowserEnv(false);
    const webglPort: PublicStageWebGLPort = { mountTile: vi.fn(async () => null), disposeAll: vi.fn() };
    const el1 = { id: 'el1' } as unknown as HTMLElement;
    const el2 = { id: 'el2' } as unknown as HTMLElement;

    const r1 = hookHarness.render(() => usePublicStageHydration(['b1', 'b2'], webglPort));
    r1.registerTileRef('b1', el1);
    r1.registerTileRef('b2', el2);
    env.triggerIntersection([
      { target: el1, intersectionRatio: 0.4 },
      { target: el2, intersectionRatio: 0.85 },
    ]);

    const beforeGesture = hookHarness.render(() => usePublicStageHydration(['b1', 'b2'], webglPort));
    expect(beforeGesture.activeBlockId).toBeNull();

    env.triggerUserGesture('scroll');
    const r2 = hookHarness.render(() => usePublicStageHydration(['b1', 'b2'], webglPort));
    expect(r2.activeBlockId).toBe('b2');

    r2.preferBlock('b1');
    const r3 = hookHarness.render(() => usePublicStageHydration(['b1', 'b2'], webglPort));
    expect(r3.activeBlockId).toBe('b1');

    r3.markContextLost('b1');
    const r4 = hookHarness.render(() => usePublicStageHydration(['b1', 'b2'], webglPort));
    expect(r4.activeBlockId).toBe('b2');

    env.setReducedMotion(true);
    const r5 = hookHarness.render(() => usePublicStageHydration(['b1', 'b2'], webglPort));
    expect(r5.prefersReducedMotion).toBe(true);
    expect(r5.activeBlockId).toBeNull();
    expect(webglPort.disposeAll).toHaveBeenCalled();

    hookHarness.reset();
    expect(env.disconnect).toHaveBeenCalled();
  });

  it('giữ nguyên tham chiếu visibleRatios khi IntersectionObserver báo lại cùng tỷ lệ để tránh vòng lặp re-render 60Hz', () => {
    const env = createFakeBrowserEnv(false);
    const el1 = { id: 'el1' } as unknown as HTMLElement;

    const r1 = hookHarness.render(() => usePublicStageHydration(['b1']));
    r1.registerTileRef('b1', el1);

    env.triggerIntersection([{ target: el1, intersectionRatio: 0.75 }]);
    const updatesAfterFirst = hookHarness.getStateUpdates();
    expect(updatesAfterFirst).toBe(1);

    env.triggerIntersection([{ target: el1, intersectionRatio: 0.75 }]);
    expect(hookHarness.getStateUpdates()).toBe(updatesAfterFirst);
  });

  it('tắt hẳn WebGL toàn trang khi thiếu WebGLRenderingContext hoặc adapter báo isUnavailable() để không retry tile #2', () => {
    const noGlEnv = createFakeBrowserEnv(false, false);
    const el1 = { id: 'el1' } as unknown as HTMLElement;
    const el2 = { id: 'el2' } as unknown as HTMLElement;
    hookHarness.render(() => usePublicStageHydration(['b1', 'b2'])).registerTileRef('b1', el1);
    noGlEnv.triggerIntersection([{ target: el1, intersectionRatio: 0.9 }]);
    noGlEnv.triggerUserGesture('scroll');
    expect(hookHarness.render(() => usePublicStageHydration(['b1', 'b2'])).activeBlockId).toBeNull();

    hookHarness.reset();
    const env = createFakeBrowserEnv(false, true);
    let unavailable = false;
    const port: PublicStageWebGLPort = {
      mountTile: vi.fn(async () => null),
      disposeAll: vi.fn(),
      isUnavailable: () => unavailable,
    };
    const r1 = hookHarness.render(() => usePublicStageHydration(['b1', 'b2'], port));
    r1.registerTileRef('b1', el1);
    r1.registerTileRef('b2', el2);
    env.triggerIntersection([
      { target: el1, intersectionRatio: 0.9 },
      { target: el2, intersectionRatio: 0.8 },
    ]);
    env.triggerUserGesture('scroll');
    const r2 = hookHarness.render(() => usePublicStageHydration(['b1', 'b2'], port));
    expect(r2.activeBlockId).toBe('b1');
    unavailable = true;
    r2.markContextLost('b1');
    expect(hookHarness.render(() => usePublicStageHydration(['b1', 'b2'], port)).activeBlockId).toBeNull();
  });
});
