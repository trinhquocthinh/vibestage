import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import type { StudioParamValue } from '../../../application/orchestrateStudioActions.js';
import type { MountedStudioScene, StudioScenePort } from '../../../application/ports/studioScenePort.js';
import {
  StudioViewportToolbar,
  ViewportStatusLayer,
  type ViewportDisplayMode,
  type ViewportPhase,
} from './StudioViewportToolbar.js';
import './StudioViewport.css';

interface StudioViewportProps {
  readonly presetId: string;
  readonly presetName: string;
  readonly initialParams: Readonly<Record<string, StudioParamValue>>;
  readonly scenePort: StudioScenePort;
  readonly publishedPosterUrl: string | null;
  readonly onSceneHandleChange: (handle: MountedStudioScene | null) => void;
}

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

async function mountSceneWithFallback(args: {
  readonly host: HTMLElement;
  readonly presetId: string;
  readonly initialParams: Readonly<Record<string, StudioParamValue>>;
  readonly scenePort: StudioScenePort;
  readonly isCancelled: () => boolean;
  readonly onMounted: (mounted: MountedStudioScene, detach: () => void) => void;
  readonly onFallback: (reason: string) => void;
}): Promise<void> {
  try {
    const mounted = await args.scenePort.mount(args.host, {
      presetId: args.presetId,
      initialParams: { ...args.initialParams },
      reducedMotion: readReducedMotionPreference(),
    });
    if (args.isCancelled()) {
      mounted.dispose();
      return;
    }
    const detach = attachViewportObservers(args.host, mounted, () => {
      if (args.isCancelled()) return;
      mounted.dispose();
      args.onFallback('WebGL context was lost. Switched safely to static preview mode.');
    });
    args.onMounted(mounted, detach);
  } catch {
    if (!args.isCancelled()) {
      args.onFallback('WebGL is unavailable on this device. Running in static preview mode.');
    }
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
    void mountSceneWithFallback({
      host,
      presetId,
      initialParams: initialParamsRef.current,
      scenePort,
      isCancelled: () => cancelled,
      onMounted(mounted, detach) {
        detachObservers = detach;
        handleRef.current = mounted;
        onSceneHandleChange(mounted);
        setFallbackReason(null);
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

function useTiltSensorToggle(presetId: string, handleRef: RefObject<MountedStudioScene | null>) {
  const [state, setState] = useState<{ presetId: string; enabled: boolean; note: string | null }>({
    presetId,
    enabled: false,
    note: null,
  });
  const enabled = state.presetId === presetId ? state.enabled : false;
  const note = state.presetId === presetId ? state.note : null;

  const toggle = () => {
    const handle = handleRef.current;
    if (!handle?.setTiltSensorEnabled) return;
    const nextEnabled = !enabled;
    void handle.setTiltSensorEnabled(nextEnabled).then((active) => {
      setState({
        presetId,
        enabled: active,
        note: nextEnabled && !active ? 'Device tilt unavailable — pointer control active' : null,
      });
    });
  };

  return { enabled, note, toggle };
}

export function StudioViewport(props: StudioViewportProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [displayMode, setDisplayMode] = useState<ViewportDisplayMode>('web');
  const { handleRef, phase, fallbackReason } = useStudioViewportMount(
    hostRef,
    props.presetId,
    props.initialParams,
    props.scenePort,
    props.onSceneHandleChange,
  );
  const tilt = useTiltSensorToggle(props.presetId, handleRef);

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!handleRef.current || readReducedMotionPreference()) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    handleRef.current.setPointerTilt(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -(((event.clientY - rect.top) / rect.height) * 2 - 1),
    );
  };

  return (
    <section
      className={`vs-viewport${displayMode === 'carousel' ? ' vs-viewport--carousel' : ''}`}
      aria-label="Interactive 3D Scene Preview"
      data-testid="studio-viewport"
    >
      <div
        ref={hostRef}
        className="vs-viewport__canvas-host"
        role="img"
        aria-label={`Interactive 3D preview of ${props.presetName}`}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => handleRef.current?.setPointerTilt(0, 0)}
      />
      <ViewportStatusLayer
        phase={phase}
        presetName={props.presetName}
        fallbackReason={fallbackReason}
        publishedPosterUrl={props.publishedPosterUrl}
      />
      <StudioViewportToolbar
        phase={phase}
        displayMode={displayMode}
        tiltEnabled={tilt.enabled}
        tiltNote={tilt.note}
        onToggleDisplayMode={() => setDisplayMode((prev) => (prev === 'web' ? 'carousel' : 'web'))}
        onToggleTiltSensor={tilt.toggle}
      />
    </section>
  );
}
