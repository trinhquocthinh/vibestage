import { describe, expect, it, vi } from 'vitest';
import {
  createBrowserTiltSensorEnvironment,
  createTiltController,
  type TiltController,
  type TiltFallbackReason,
  type TiltOrientationReading,
  type TiltSensorEnvironment,
} from './createTiltController.js';
import { SCENE_INPUT_MODE, type SceneInputMode } from './sceneInputMode.js';

const { POINTER, TILT, STATIC } = SCENE_INPUT_MODE;
type ReadingFn = (reading: TiltOrientationReading) => void;
const res = (activeInputMode: SceneInputMode, fallbackReason: TiltFallbackReason | null) => ({
  activeInputMode,
  fallbackReason,
});

function createFakeSensorEnv(overrides?: Partial<TiltSensorEnvironment>) {
  const listeners = new Set<ReadingFn>();
  const addOrientationListener = vi.fn((fn: ReadingFn) => listeners.add(fn));
  const removeOrientationListener = vi.fn((fn: ReadingFn) => listeners.delete(fn));
  const env: TiltSensorEnvironment = {
    isSupported: true,
    addOrientationListener,
    removeOrientationListener,
    ...overrides,
  };
  return {
    env,
    addOrientationListener,
    listenerCount: () => listeners.size,
    emit: (r: TiltOrientationReading) => listeners.forEach((fn) => fn(r)),
  };
}

function createFakeWindow(mode: 'none' | 'android' | 'ios') {
  const listeners = new Set<EventListener>();
  const ctor: { requestPermission?: ReturnType<typeof vi.fn> } | undefined = mode === 'none' ? undefined : {};
  if (mode === 'ios' && ctor) {
    ctor.requestPermission = vi.fn(function (this: unknown) {
      if (this !== ctor) throw new TypeError('Illegal invocation');
      return Promise.resolve('granted' as const);
    });
  }
  const win = {
    ...(ctor ? { DeviceOrientationEvent: ctor } : {}),
    addEventListener: vi.fn((_type: string, fn: EventListener) => listeners.add(fn)),
    removeEventListener: vi.fn((_type: string, fn: EventListener) => listeners.delete(fn)),
  } as unknown as Window;
  const dispatch = (beta: number | null, gamma: number | null) =>
    [...listeners].forEach((fn) => fn({ beta, gamma } as unknown as Event));
  return { win, requestPermission: ctor?.requestPermission, listenerCount: () => listeners.size, dispatch };
}

function runPermissionRace(interrupt: (ctrl: TiltController) => void) {
  let resolve!: (value: 'granted' | 'denied') => void;
  const requestPermission = vi.fn(
    () =>
      new Promise<'granted' | 'denied'>((r) => {
        resolve = r;
      }),
  );
  const fakeEnv = createFakeSensorEnv({ requestPermission });
  const onTiltChange = vi.fn();
  const onModeChange = vi.fn();
  const ctrl = createTiltController({ onTiltChange, onModeChange, environment: fakeEnv.env });
  const pending = ctrl.enableDeviceTilt();
  interrupt(ctrl);
  resolve('granted');
  return { ctrl, pending, fakeEnv, onTiltChange, onModeChange };
}

function expectLastPositiveZero(mock: ReturnType<typeof vi.fn>): void {
  const [x, y] = mock.mock.calls.at(-1) as [number, number];
  expect(Object.is(x, 0) && Object.is(y, 0)).toBe(true);
}

describe('createTiltController (SPEC-002 / TC-005 / BR-030)', () => {
  it('TC-005: tự động hạ về pointer không văng lỗi khi quyền cảm biến bị từ chối hoặc ném NotAllowedError', async () => {
    const onTiltChange = vi.fn();
    const onModeChange = vi.fn();
    const denied = createFakeSensorEnv({ requestPermission: vi.fn(async () => 'denied' as const) });
    const ctrl = createTiltController({ onTiltChange, onModeChange, environment: denied.env });
    expect(await ctrl.enableDeviceTilt()).toEqual(res(POINTER, 'permission_denied'));
    expect(ctrl.getActiveInputMode()).toBe(POINTER);
    expect(onModeChange).not.toHaveBeenCalled();
    expect(denied.listenerCount()).toBe(0);

    ctrl.setPointerNormalized(0.5, -0.25);
    ctrl.setPointerFromBounds(150, 50, { left: 100, top: 50, width: 200, height: 100 });
    expect(onTiltChange).toHaveBeenNthCalledWith(1, 0.5, -0.25);
    expect(onTiltChange).toHaveBeenNthCalledWith(2, -0.5, -1);

    const errEnv = createFakeSensorEnv({
      requestPermission: vi.fn(() => Promise.reject(new DOMException('Denied', 'NotAllowedError'))),
    });
    const ctrlErr = createTiltController({ onTiltChange: vi.fn(), environment: errEnv.env });
    expect(await ctrlErr.enableDeviceTilt()).toEqual(res(POINTER, 'permission_denied'));
  });

  it('iOS Safari: giữ đúng this cho requestPermission, căn tâm mẫu đầu, kẹp [-1, 1] và recalibrate', async () => {
    const onTiltChange = vi.fn();
    const onModeChange = vi.fn();
    const ios = createFakeWindow('ios');
    const env = createBrowserTiltSensorEnvironment(ios.win);
    const ctrl = createTiltController({ onTiltChange, onModeChange, maxTiltDeg: 30, environment: env });

    expect(await ctrl.enableDeviceTilt()).toEqual(res(TILT, null));
    expect(onModeChange).toHaveBeenCalledWith(TILT);
    expect(ios.requestPermission).toHaveBeenCalledTimes(1);
    expect(await ctrl.enableDeviceTilt()).toEqual(res(TILT, null));
    expect(ios.requestPermission).toHaveBeenCalledTimes(1);

    // Mẫu đầu tiên (beta: 45, gamma: 0) làm baseline cân bằng (0, 0), mẫu sau kẹp [-1, 1].
    ios.dispatch(45, 0);
    expect(onTiltChange).toHaveBeenLastCalledWith(0, 0);
    ios.dispatch(60, -15);
    expect(onTiltChange).toHaveBeenLastCalledWith(-0.5, 0.5);
    ios.dispatch(120, -90);
    expect(onTiltChange).toHaveBeenLastCalledWith(-1, 1);

    // recalibrate() đặt lại tâm mới cho mẫu tiếp theo.
    ctrl.recalibrate();
    expect(onTiltChange).toHaveBeenLastCalledWith(0, 0);
    ios.dispatch(60, 10);
    expect(onTiltChange).toHaveBeenLastCalledWith(0, 0);
    ios.dispatch(75, 25);
    expect(onTiltChange).toHaveBeenLastCalledWith(0.5, 0.5);

    ctrl.dispose();
    expect(ios.listenerCount()).toBe(0);
  });

  it('hạ về pointer khi phần cứng không hỗ trợ hoặc sự kiện đầu tiên có beta/gamma bằng null', async () => {
    const unsupported = createFakeSensorEnv({ isSupported: false });
    const c1 = createTiltController({ onTiltChange: vi.fn(), environment: unsupported.env });
    expect(await c1.enableDeviceTilt()).toEqual(res(POINTER, 'unsupported_hardware'));
    expect(unsupported.addOrientationListener).not.toHaveBeenCalled();

    const onTiltChange = vi.fn();
    const onModeChange = vi.fn();
    const desktop = createFakeSensorEnv();
    const c2 = createTiltController({ onTiltChange, onModeChange, environment: desktop.env });
    expect(await c2.enableDeviceTilt()).toEqual(res(TILT, null));

    desktop.emit({ beta: null, gamma: null });
    expect(desktop.listenerCount()).toBe(0);
    expect(c2.getActiveInputMode()).toBe(POINTER);
    expect(onModeChange).toHaveBeenLastCalledWith(POINTER);
    expect(onTiltChange).toHaveBeenLastCalledWith(0, 0);

    c2.setPointerNormalized(0.4, -0.6);
    expect(onTiltChange).toHaveBeenLastCalledWith(0.4, -0.6);
  });

  it('chống async race: dispose, reducedMotion hoặc disableDeviceTilt lúc đang chờ xin quyền không gắn listener', async () => {
    const disposedRace = runPermissionRace((c) => c.dispose());
    expect(await disposedRace.pending).toEqual(res(STATIC, 'disposed'));
    expect(disposedRace.fakeEnv.addOrientationListener).not.toHaveBeenCalled();
    expect(disposedRace.onModeChange).not.toHaveBeenCalled();
    expect(await disposedRace.ctrl.enableDeviceTilt()).toEqual(res(STATIC, 'disposed'));

    const reducedRace = runPermissionRace((c) => c.setReducedMotion(true));
    expect(await reducedRace.pending).toEqual(res(STATIC, 'reduced_motion'));
    expect(reducedRace.fakeEnv.addOrientationListener).not.toHaveBeenCalled();
    expect(reducedRace.onModeChange).toHaveBeenCalledWith(STATIC);
    expect(reducedRace.onTiltChange).toHaveBeenLastCalledWith(0, 0);

    const disableRace = runPermissionRace((c) => c.disableDeviceTilt());
    expect(await disableRace.pending).toEqual(res(POINTER, null));
    expect(disableRace.fakeEnv.addOrientationListener).not.toHaveBeenCalled();
  });

  it('BR-030 / NFR-6: khóa static khi reducedMotion, không ghi đè pointer lúc tilt, kiểm tra bounds và maxTiltDeg', async () => {
    const onTiltStatic = vi.fn();
    const reqPerm = vi.fn(async () => 'granted' as const);
    const cStatic = createTiltController({
      onTiltChange: onTiltStatic,
      reducedMotion: true,
      environment: createFakeSensorEnv({ requestPermission: reqPerm }).env,
    });
    expect(cStatic.getActiveInputMode()).toBe(STATIC);
    expect(await cStatic.enableDeviceTilt()).toEqual(res(STATIC, 'reduced_motion'));
    expect(reqPerm).not.toHaveBeenCalled();
    expect(onTiltStatic).toHaveBeenLastCalledWith(0, 0);
    cStatic.setReducedMotion(false);
    expect(cStatic.getActiveInputMode()).toBe(POINTER);

    const onTilt = vi.fn();
    const onMode = vi.fn();
    const tiltEnv = createFakeSensorEnv();
    const ctrl = createTiltController({
      onTiltChange: onTilt,
      onModeChange: onMode,
      environment: tiltEnv.env,
    });
    await ctrl.enableDeviceTilt();
    ctrl.setPointerNormalized(0.9, 0.9);
    expect(onTilt).not.toHaveBeenCalled();

    ctrl.disableDeviceTilt();
    expect(tiltEnv.listenerCount()).toBe(0);
    expect(ctrl.getActiveInputMode()).toBe(POINTER);
    expect(onMode).toHaveBeenLastCalledWith(POINTER);
    expect(onTilt).toHaveBeenLastCalledWith(0, 0);

    // Chuẩn hóa quanh tâm khung, kẹp [-1, 1], bỏ qua bounds sai và khử -0.
    const box = { left: 50, top: 25, width: 200, height: 100 };
    ctrl.setPointerFromBounds(150, 75, box);
    expectLastPositiveZero(onTilt);
    ctrl.setPointerFromBounds(400, -50, box);
    expect(onTilt).toHaveBeenLastCalledWith(1, -1);
    const beforeInvalid = onTilt.mock.calls.length;
    ctrl.setPointerFromBounds(10, 10, { left: 0, top: 0, width: 0, height: 100 });
    expect(onTilt.mock.calls.length).toBe(beforeInvalid);

    ctrl.setPointerNormalized(-0, Number.NaN);
    expectLastPositiveZero(onTilt);
    ctrl.resetPointer();
    expect(onTilt).toHaveBeenLastCalledWith(0, 0);

    for (const bad of [0, -10, Number.NaN]) {
      expect(() => createTiltController({ onTiltChange: vi.fn(), maxTiltDeg: bad })).toThrow(RangeError);
    }
  });

  it('createBrowserTiltSensorEnvironment xử lý window thiếu/có DeviceOrientationEvent và gắn/gỡ listener đúng', () => {
    const none = createFakeWindow('none');
    const unsupported = createBrowserTiltSensorEnvironment(none.win);
    expect(unsupported.isSupported).toBe(false);
    expect(unsupported.requestPermission).toBeUndefined();
    unsupported.addOrientationListener(vi.fn());
    expect(none.listenerCount()).toBe(0);

    const android = createFakeWindow('android');
    const env = createBrowserTiltSensorEnvironment(android.win);
    expect(env.isSupported).toBe(true);
    expect(env.requestPermission).toBeUndefined();
    const spy = vi.fn();
    env.addOrientationListener(spy);
    env.addOrientationListener(spy);
    expect(android.listenerCount()).toBe(1);
    android.dispatch(12.5, -8.25);
    expect(spy).toHaveBeenCalledWith({ beta: 12.5, gamma: -8.25 });
    env.removeOrientationListener(spy);
    expect(android.listenerCount()).toBe(0);
  });
});
