import { describe, expect, it, vi } from 'vitest';
import type { AsyncPanelState } from './orchestrateAdminOps.js';
import { createTabLoadCoordinator } from './tabLoadCoordinator.js';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe('createTabLoadCoordinator (chống race condition đổi tab nhanh & giữ state sau Refresh)', () => {
  it('đổi tab khi request đang bay rồi quay lại phải fetch lại sạch sẽ, không kẹt skeleton', async () => {
    const coordinator = createTabLoadCoordinator<string>();
    const states: Array<AsyncPanelState<string>> = [];
    const onForbidden = vi.fn();

    const first = deferred<{ readonly state: AsyncPanelState<string> }>();
    const second = deferred<{ readonly state: AsyncPanelState<string> }>();
    const loader = vi
      .fn<() => Promise<{ readonly state: AsyncPanelState<string> }>>()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    // Mở tab lần 1 -> đổi tab rời đi trước khi request xong:
    const cleanup1 = coordinator.sync(true, 0, loader, (s) => states.push(s), onForbidden);
    expect(states[states.length - 1]).toEqual({ status: 'loading' });
    cleanup1();

    // Response 1 về muộn -> bị bỏ qua, loadedNonce không được đánh dấu đã xong:
    first.resolve({ state: { status: 'ready', data: 'stale' } });
    await Promise.resolve();
    expect(coordinator.hasLoaded()).toBe(false);

    // Quay lại tab với cùng nonce=0 -> PHẢI gọi lại loader lần 2 thay vì kẹt ở loading:
    coordinator.sync(true, 0, loader, (s) => states.push(s), onForbidden);
    expect(loader).toHaveBeenCalledTimes(2);
    second.resolve({ state: { status: 'ready', data: 'fresh' } });
    await Promise.resolve();
    expect(states[states.length - 1]).toEqual({ status: 'ready', data: 'fresh' });
    expect(coordinator.hasLoaded()).toBe(true);
  });

  it('sau khi Refresh (nonce=1) hoàn tất, đổi tab qua lại KHÔNG fetch thừa và chỉ tải lại khi bị invalidate (nonce=2)', async () => {
    const coordinator = createTabLoadCoordinator<string>();
    const setState = vi.fn();
    const onForbidden = vi.fn();
    const loader = vi.fn(async () => ({ state: { status: 'ready' as const, data: 'v1' } }));

    // Lần Refresh nonce=1 hoàn tất:
    coordinator.sync(true, 1, loader, setState, onForbidden);
    await Promise.resolve();
    expect(loader).toHaveBeenCalledTimes(1);

    // Rời tab rồi quay lại cùng nonce=1 -> giữ nguyên state & draft, không gọi lại loader:
    coordinator.sync(false, 1, loader, setState, onForbidden);
    coordinator.sync(true, 1, loader, setState, onForbidden);
    expect(loader).toHaveBeenCalledTimes(1);

    // Sau mutation tăng nonce=2 -> mở tab lại tự fetch bản mới nhất:
    coordinator.sync(true, 2, loader, setState, onForbidden);
    await Promise.resolve();
    expect(loader).toHaveBeenCalledTimes(2);
  });
});
