import { SCENE_INPUT_MODE, type SceneInputMode } from './sceneInputMode.js';

export const DEFAULT_MAX_TILT_DEG = 30;

export type TiltFallbackReason =
  'permission_denied' | 'unsupported_hardware' | 'null_sensor_reading' | 'reduced_motion' | 'disposed';

export type TiltOrientationReading = { readonly beta: number | null; readonly gamma: number | null };
type OrientationReadingListener = (reading: TiltOrientationReading) => void;

export interface TiltSensorEnvironment {
  readonly isSupported: boolean;
  readonly requestPermission?: () => Promise<'granted' | 'denied'>;
  addOrientationListener(listener: OrientationReadingListener): void;
  removeOrientationListener(listener: OrientationReadingListener): void;
}

export type TiltPointerBounds = {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
};

export type EnableTiltResult = {
  readonly activeInputMode: SceneInputMode;
  readonly fallbackReason: TiltFallbackReason | null;
};

export interface CreateTiltControllerOptions {
  readonly onTiltChange: (nx: number, ny: number) => void;
  readonly onModeChange?: (mode: SceneInputMode) => void;
  readonly maxTiltDeg?: number;
  readonly reducedMotion?: boolean;
  readonly environment?: TiltSensorEnvironment;
}

export interface TiltController {
  getActiveInputMode(): SceneInputMode;
  enableDeviceTilt(): Promise<EnableTiltResult>;
  disableDeviceTilt(): void;
  recalibrate(): void;
  setPointerNormalized(nx: number, ny: number): void;
  setPointerFromBounds(clientX: number, clientY: number, bounds: TiltPointerBounds): void;
  resetPointer(): void;
  setReducedMotion(reduced: boolean): void;
  dispose(): void;
}

interface TiltState {
  readonly env: TiltSensorEnvironment;
  readonly maxTiltDeg: number;
  readonly options: CreateTiltControllerOptions;
  mode: SceneInputMode;
  reducedMotion: boolean;
  disposed: boolean;
  token: number;
  listener: OrientationReadingListener | null;
  baseline: { beta: number; gamma: number } | null;
}

const toFiniteOrNull = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;
function makeResult(mode: SceneInputMode, reason: TiltFallbackReason | null): EnableTiltResult {
  return { activeInputMode: mode, fallbackReason: reason };
}
function clampNormalized(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const clamped = Math.max(-1, Math.min(1, value));
  return Object.is(clamped, -0) ? 0 : clamped;
}
function emitTilt(state: TiltState, nx: number, ny: number): void {
  if (!state.disposed) state.options.onTiltChange(clampNormalized(nx), clampNormalized(ny));
}
function transitionMode(state: TiltState, nextMode: SceneInputMode): void {
  if (state.disposed || state.mode === nextMode) return;
  state.mode = nextMode;
  state.options.onModeChange?.(nextMode);
}
function detachSensorListener(state: TiltState): void {
  if (state.listener) {
    state.env.removeOrientationListener(state.listener);
    state.listener = null;
  }
  state.baseline = null;
}

function attachSensorListener(state: TiltState): void {
  detachSensorListener(state);
  const listener: OrientationReadingListener = (reading) => {
    if (state.disposed || state.reducedMotion || state.mode !== SCENE_INPUT_MODE.TILT) return;
    const beta = toFiniteOrNull(reading.beta);
    const gamma = toFiniteOrNull(reading.gamma);
    if (beta === null || gamma === null) {
      // Desktop thường bắn beta/gamma = null; tự tháo listener và rơi về pointer (SPEC-002).
      detachSensorListener(state);
      transitionMode(state, SCENE_INPUT_MODE.POINTER);
      emitTilt(state, 0, 0);
      return;
    }
    if (state.baseline === null) {
      state.baseline = { beta, gamma };
      emitTilt(state, 0, 0);
      return;
    }
    const nx = (gamma - state.baseline.gamma) / state.maxTiltDeg;
    const ny = (beta - state.baseline.beta) / state.maxTiltDeg;
    emitTilt(state, nx, ny);
  };
  state.listener = listener;
  state.env.addOrientationListener(listener);
}

async function requestDeviceTiltAccess(state: TiltState): Promise<EnableTiltResult> {
  const { POINTER, TILT, STATIC } = SCENE_INPUT_MODE;
  if (state.disposed) return makeResult(state.mode, 'disposed');
  if (state.reducedMotion) {
    emitTilt(state, 0, 0);
    return makeResult(STATIC, 'reduced_motion');
  }
  if (state.mode === TILT && state.listener !== null) return makeResult(TILT, null);
  if (!state.env.isSupported) {
    transitionMode(state, POINTER);
    return makeResult(POINTER, 'unsupported_hardware');
  }
  const reqToken = (state.token += 1);
  if (state.env.requestPermission) {
    let permission: 'granted' | 'denied';
    try {
      permission = await state.env.requestPermission();
    } catch {
      permission = 'denied';
    }
    if (state.disposed) return makeResult(state.mode, 'disposed');
    if (state.reducedMotion) return makeResult(STATIC, 'reduced_motion');
    if (reqToken !== state.token) return makeResult(state.mode, null);
    if (permission !== 'granted') {
      transitionMode(state, POINTER);
      return makeResult(POINTER, 'permission_denied');
    }
  }
  transitionMode(state, TILT);
  attachSensorListener(state);
  return makeResult(TILT, null);
}

function applyPointerBounds(state: TiltState, x: number, y: number, b: TiltPointerBounds): void {
  if (state.disposed || state.mode !== SCENE_INPUT_MODE.POINTER) return;
  if (b.width <= 0 || b.height <= 0 || !Number.isFinite(b.width + b.height + x + y + b.left + b.top)) return;
  emitTilt(state, ((x - b.left) / b.width) * 2 - 1, ((y - b.top) / b.height) * 2 - 1);
}

function applyReducedMotion(state: TiltState, reduced: boolean): void {
  if (state.disposed) return;
  state.reducedMotion = reduced;
  if (reduced) {
    state.token += 1;
    detachSensorListener(state);
    transitionMode(state, SCENE_INPUT_MODE.STATIC);
    emitTilt(state, 0, 0);
  } else if (state.mode === SCENE_INPUT_MODE.STATIC) {
    transitionMode(state, SCENE_INPUT_MODE.POINTER);
  }
}

// Adapter đọc DeviceOrientationEvent an toàn, giữ nguyên `this` cho iOS Safari requestPermission.
export function createBrowserTiltSensorEnvironment(win?: Window): TiltSensorEnvironment {
  const target = win ?? (typeof window !== 'undefined' ? window : undefined);
  const ctor = (target as (Window & { readonly DeviceOrientationEvent?: unknown }) | undefined)
    ?.DeviceOrientationEvent;
  if (!target || ctor === undefined || ctor === null) {
    return { isSupported: false, addOrientationListener: () => {}, removeOrientationListener: () => {} };
  }
  const listenerMap = new Map<OrientationReadingListener, EventListener>();
  const baseEnv: TiltSensorEnvironment = {
    isSupported: true,
    addOrientationListener(listener) {
      if (listenerMap.has(listener)) return;
      const wrapped: EventListener = (event) => {
        const e = event as DeviceOrientationEvent;
        listener({ beta: toFiniteOrNull(e.beta), gamma: toFiniteOrNull(e.gamma) });
      };
      listenerMap.set(listener, wrapped);
      target.addEventListener('deviceorientation', wrapped);
    },
    removeOrientationListener(listener) {
      const wrapped = listenerMap.get(listener);
      if (!wrapped) return;
      listenerMap.delete(listener);
      target.removeEventListener('deviceorientation', wrapped);
    },
  };
  const isObj = typeof ctor === 'function' || typeof ctor === 'object';
  const permCtor = isObj && 'requestPermission' in ctor ? (ctor as { requestPermission?: unknown }) : null;
  if (!permCtor || typeof permCtor.requestPermission !== 'function') return baseEnv;
  const request = permCtor as { requestPermission(): Promise<'granted' | 'denied'> };
  return { ...baseEnv, requestPermission: () => request.requestPermission() };
}

// Bộ điều khiển cảm biến nghiêng kèm fallback chạm/chuột và khóa tĩnh reduced-motion (SPEC-002 / TC-005 / BR-030).
export function createTiltController(options: CreateTiltControllerOptions): TiltController {
  const maxTiltDeg = options.maxTiltDeg ?? DEFAULT_MAX_TILT_DEG;
  if (!Number.isFinite(maxTiltDeg) || maxTiltDeg <= 0)
    throw new RangeError('maxTiltDeg phải là số dương hữu hạn.');
  const reducedMotion = options.reducedMotion ?? false;
  const state: TiltState = {
    env: options.environment ?? createBrowserTiltSensorEnvironment(),
    maxTiltDeg,
    options,
    mode: reducedMotion ? SCENE_INPUT_MODE.STATIC : SCENE_INPUT_MODE.POINTER,
    reducedMotion,
    disposed: false,
    token: 0,
    listener: null,
    baseline: null,
  };
  return {
    getActiveInputMode: () => state.mode,
    enableDeviceTilt: () => requestDeviceTiltAccess(state),
    disableDeviceTilt() {
      if (state.disposed) return;
      state.token += 1;
      detachSensorListener(state);
      if (state.reducedMotion) return;
      transitionMode(state, SCENE_INPUT_MODE.POINTER);
      emitTilt(state, 0, 0);
    },
    recalibrate() {
      if (state.disposed) return;
      state.baseline = null;
      if (state.mode === SCENE_INPUT_MODE.TILT) emitTilt(state, 0, 0);
    },
    setPointerNormalized: (nx, ny) => {
      if (!state.disposed && state.mode === SCENE_INPUT_MODE.POINTER) emitTilt(state, nx, ny);
    },
    setPointerFromBounds: (x, y, bounds) => applyPointerBounds(state, x, y, bounds),
    resetPointer: () => {
      if (!state.disposed && state.mode === SCENE_INPUT_MODE.POINTER) emitTilt(state, 0, 0);
    },
    setReducedMotion: (reduced) => applyReducedMotion(state, reduced),
    dispose() {
      if (state.disposed) return;
      state.disposed = true;
      state.token += 1;
      detachSensorListener(state);
      state.mode = SCENE_INPUT_MODE.STATIC;
    },
  };
}
