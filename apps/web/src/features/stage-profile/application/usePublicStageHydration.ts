import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { selectActiveStageBlockId } from '../domain/publicStagePolicy.js';
import type { PublicStageWebGLPort } from './ports/publicStagePort.js';

const IO_THRESHOLDS = [0, 0.2, 0.25, 0.5, 0.75, 1];
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const HYDRATION_GESTURE_EVENTS = [
  'pointerdown',
  'pointermove',
  'touchstart',
  'wheel',
  'scroll',
  'keydown',
] as const;

function readPrefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

// Chỉ mở khóa tải WebGL sau tương tác đầu tiên của người dùng để bảo vệ LCP/TBT Mobile 4G (TC-054, NFR-1).
function useInteractionHydrationGate(disabled: boolean) {
  const [unlocked, setUnlocked] = useState(false);

  useEffect(() => {
    if (disabled || unlocked || typeof window === 'undefined') return;
    if (typeof window.addEventListener !== 'function') return;
    const unlock = () => setUnlocked(true);
    for (const eventName of HYDRATION_GESTURE_EVENTS) {
      window.addEventListener(eventName, unlock, { passive: true, once: true });
    }
    return () => {
      for (const eventName of HYDRATION_GESTURE_EVENTS) {
        window.removeEventListener(eventName, unlock);
      }
    };
  }, [disabled, unlocked]);

  const unlockNow = useCallback(() => setUnlocked(true), []);
  return { unlocked: !disabled && unlocked, unlockNow };
}

function useReducedMotionPreference(webglPort?: PublicStageWebGLPort): boolean {
  const [reduced, setReduced] = useState<boolean>(readPrefersReducedMotion);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(REDUCED_MOTION_QUERY);
    if (media.matches) webglPort?.disposeAll();
    const onChange = (event: { readonly matches: boolean }) => {
      setReduced(event.matches);
      if (event.matches) webglPort?.disposeAll();
    };
    media.addEventListener?.('change', onChange);
    return () => {
      media.removeEventListener?.('change', onChange);
    };
  }, [webglPort]);
  return reduced;
}

function useTileVisibilityRatios(webglPort?: PublicStageWebGLPort) {
  const [visibleRatios, setVisibleRatios] = useState<Readonly<Record<string, number>>>({});
  const observerRef = useRef<IntersectionObserver | null>(null);
  const blockToElRef = useRef<Map<string, Element>>(new Map());
  const elToBlockRef = useRef<WeakMap<Element, string>>(new WeakMap());

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') {
      return () => webglPort?.disposeAll();
    }
    const observer = new IntersectionObserver(
      (entries) => {
        setVisibleRatios((prev) => {
          let next: Record<string, number> | null = null;
          for (const entry of entries) {
            const id = elToBlockRef.current.get(entry.target);
            if (!id || prev[id] === entry.intersectionRatio) continue;
            next ??= { ...prev };
            next[id] = entry.intersectionRatio;
          }
          return next ?? prev;
        });
      },
      { threshold: IO_THRESHOLDS },
    );
    observerRef.current = observer;
    for (const el of blockToElRef.current.values()) observer.observe(el);
    return () => {
      observer.disconnect();
      observerRef.current = null;
      webglPort?.disposeAll();
    };
  }, [webglPort]);

  const registerTileRef = useCallback((blockId: string, element: HTMLElement | null) => {
    const prevEl = blockToElRef.current.get(blockId);
    if (prevEl && prevEl !== element) {
      observerRef.current?.unobserve(prevEl);
      blockToElRef.current.delete(blockId);
    }
    if (element) {
      blockToElRef.current.set(blockId, element);
      elToBlockRef.current.set(element, blockId);
      observerRef.current?.observe(element);
    }
  }, []);

  return { visibleRatios, registerTileRef };
}

// Hook điều phối Lazy WebGL Hydration (<= 1 khối active) theo IntersectionObserver, tương tác đầu & prefers-reduced-motion (TC-024, TC-025, TC-054).
export function usePublicStageHydration(blockIds: readonly string[], webglPort?: PublicStageWebGLPort) {
  const prefersReducedMotion = useReducedMotionPreference(webglPort);
  const { unlocked, unlockNow } = useInteractionHydrationGate(prefersReducedMotion);
  const { visibleRatios, registerTileRef } = useTileVisibilityRatios(webglPort);
  const [preferredBlockId, setPreferredBlockId] = useState<string | null>(null);
  const [contextLostIds, setContextLostIds] = useState<ReadonlySet<string>>(() => new Set());

  const preferBlock = useCallback(
    (blockId: string) => {
      unlockNow();
      setPreferredBlockId(blockId);
    },
    [unlockNow],
  );

  const markContextLost = useCallback((blockId: string) => {
    setContextLostIds((prev) => {
      if (prev.has(blockId)) return prev;
      const next = new Set(prev);
      next.add(blockId);
      return next;
    });
  }, []);

  const activeBlockId = useMemo(
    () =>
      unlocked
        ? selectActiveStageBlockId({
            blockIds,
            visibleRatios,
            preferredBlockId,
            prefersReducedMotion,
            contextLostBlockIds: contextLostIds,
          })
        : null,
    [unlocked, blockIds, visibleRatios, preferredBlockId, prefersReducedMotion, contextLostIds],
  );

  return { activeBlockId, prefersReducedMotion, registerTileRef, preferBlock, markContextLost };
}
