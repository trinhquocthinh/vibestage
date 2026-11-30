import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import type { StudioParamValue } from '../../../application/orchestrateStudioActions.js';
import type { MountedStudioScene, StudioScenePort } from '../../../application/ports/studioScenePort.js';
import './StudioViewport.css';

interface StudioViewportProps {
  readonly presetId: string;
  readonly presetName: string;
  readonly initialParams: Readonly<Record<string, StudioParamValue>>;
  readonly scenePort: StudioScenePort;
  readonly publishedPosterUrl: string | null;
  readonly onSceneHandleChange: (handle: MountedStudioScene | null) => void;
}

type ViewportPhase = 'mounting' | 'live' | 'fallback';

function readReducedMotionPreference(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;
}

function attachViewportObservers(
  host: HTMLElement,
  handle: MountedStudioScene,
  onContextLost: () => void,
): () => void {
  const handleLost = (event: Event) => {
    event.preventDefault();
    onContextLost();
  };
  const canvas = host.querySelector('canvas');
  canvas?.addEventListener('webglcontextlost', handleLost);

  const observer =
    typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver((entries) => {
          const rect = entries[0]?.contentRect;
          if (rect && rect.width > 0 && rect.height > 0) {
            handle.resize(Math.round(rect.width), Math.round(rect.height));
          }
        })
      : null;
  observer?.observe(host);

  const mediaQuery =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
  const handleMotionChange = (event: MediaQueryListEvent) => handle.setReducedMotion(event.matches);
  mediaQuery?.addEventListener('change', handleMotionChange);

  return () => {
    canvas?.removeEventListener('webglcontextlost', handleLost);
    observer?.disconnect();
    mediaQuery?.removeEventListener('change', handleMotionChange);
  };
}

interface MountViewportLifecycle {
  readonly host: HTMLElement;
  readonly presetId: string;
  readonly initialParams: Readonly<Record<string, StudioParamValue>>;
  readonly scenePort: StudioScenePort;
  readonly isCancelled: () => boolean;
  readonly onMounted: (handle: MountedStudioScene, detach: () => void) => void;
  readonly onFallback: (reason: string) => void;
}

async function mountViewportScene(ctx: MountViewportLifecycle): Promise<void> {
  try {
    const mounted = await ctx.scenePort.mount(ctx.host, {
      presetId: ctx.presetId,
      initialParams: { ...ctx.initialParams },
      reducedMotion: readReducedMotionPreference(),
    });
    if (ctx.isCancelled()) {
      mounted.dispose();
      return;
    }
    const detach = attachViewportObservers(ctx.host, mounted, () => {
      if (ctx.isCancelled()) return;
      mounted.dispose();
      ctx.onFallback('WebGL context was lost. Switched safely to static preview mode.');
    });
    ctx.onMounted(mounted, detach);
  } catch {
    if (ctx.isCancelled()) return;
    ctx.onFallback('WebGL is unavailable on this device. Running in static preview mode.');
  }
}

function useStudioViewportMount(
  hostRef: RefObject<HTMLDivElement | null>,
  presetId: string,
  initialParams: Readonly<Record<string, StudioParamValue>>,
  scenePort: StudioScenePort,
  onSceneHandleChange: (handle: MountedStudioScene | null) => void,
) {
  const handleRef = useRef<MountedStudioScene | null>(null);
  const initialParamsRef = useRef(initialParams);
  const [phase, setPhase] = useState<ViewportPhase>('mounting');
  const [fallbackReason, setFallbackReason] = useState<string | null>(null);

  useEffect(() => {
    initialParamsRef.current = initialParams;
  }, [initialParams]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;

    let cancelled = false;
    let detachObservers: (() => void) | null = null;
    setPhase('mounting');
    setFallbackReason(null);

    void mountViewportScene({
      host,
      presetId,
      initialParams: initialParamsRef.current,
      scenePort,
      isCancelled: () => cancelled,
      onMounted(mounted, detach) {
        detachObservers = detach;
        handleRef.current = mounted;
        onSceneHandleChange(mounted);
        setPhase('live');
      },
      onFallback(reason) {
        handleRef.current = null;
        onSceneHandleChange(null);
        setFallbackReason(reason);
        setPhase('fallback');
      },
    });

    return () => {
      cancelled = true;
      detachObservers?.();
      handleRef.current?.dispose();
      handleRef.current = null;
      onSceneHandleChange(null);
    };
  }, [hostRef, presetId, scenePort, onSceneHandleChange]);

  return { handleRef, phase, fallbackReason };
}

function ViewportStatusLayer({
  phase,
  presetName,
  fallbackReason,
  publishedPosterUrl,
}: {
  readonly phase: ViewportPhase;
  readonly presetName: string;
  readonly fallbackReason: string | null;
  readonly publishedPosterUrl: string | null;
}) {
  if (phase === 'mounting') {
    return (
      <div className="vs-viewport__overlay" role="status" aria-live="polite">
        <span className="vs-viewport__spinner" aria-hidden="true" />
        <p className="vs-viewport__status-text">Initializing 3D scene...</p>
      </div>
    );
  }
  if (phase !== 'fallback') return null;

  return (
    <div className="vs-viewport__fallback" role="status">
      <p className="vs-viewport__fallback-banner">{fallbackReason}</p>
      {publishedPosterUrl ? (
        <img
          className="vs-viewport__fallback-poster"
          src={publishedPosterUrl}
          alt={`Static HeroKeyframe poster for ${presetName}`}
        />
      ) : (
        <p className="vs-viewport__fallback-hint">
          HeroKeyframe static poster will appear here once published.
        </p>
      )}
    </div>
  );
}

export function StudioViewport({
  presetId,
  presetName,
  initialParams,
  scenePort,
  publishedPosterUrl,
  onSceneHandleChange,
}: StudioViewportProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const { handleRef, phase, fallbackReason } = useStudioViewportMount(
    hostRef,
    presetId,
    initialParams,
    scenePort,
    onSceneHandleChange,
  );

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!handleRef.current || readReducedMotionPreference()) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((event.clientY - rect.top) / rect.height) * 2 - 1);
    handleRef.current.setPointerTilt(nx, ny);
  };

  return (
    <section className="vs-viewport" aria-label="Interactive 3D Scene Preview">
      <div
        ref={hostRef}
        className="vs-viewport__canvas-host"
        role="img"
        aria-label={`Interactive 3D preview of ${presetName}`}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => handleRef.current?.setPointerTilt(0, 0)}
      />
      <ViewportStatusLayer
        phase={phase}
        presetName={presetName}
        fallbackReason={fallbackReason}
        publishedPosterUrl={publishedPosterUrl}
      />
      <div className="vs-viewport__hud" aria-hidden="true">
        <span className="vs-viewport__chip">HERO 1080×1350</span>
        <span className="vs-viewport__chip">{phase === 'live' ? 'WEBGL LIVE' : phase.toUpperCase()}</span>
      </div>
    </section>
  );
}
