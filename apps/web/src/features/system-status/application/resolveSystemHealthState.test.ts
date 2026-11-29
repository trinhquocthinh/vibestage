import { describe, expect, it, vi } from 'vitest';
import { bindSystemHealthEffect, type SystemHealthSnapshot } from './resolveSystemHealthState.js';

async function flushAsync(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('bindSystemHealthEffect', () => {
  it('trả trạng thái ready khi API báo ok: true', async () => {
    let snapshot: SystemHealthSnapshot | undefined;
    bindSystemHealthEffect(
      { fetchHealth: async () => ({ ok: true, dbLatencyMs: 3.25, environment: 'sit' }) },
      (next) => {
        snapshot = next;
      },
    );
    await flushAsync();
    expect(snapshot).toEqual({
      status: 'ready',
      environment: 'sit',
      latencyLabel: '3.3 ms',
      errorMessage: null,
    });
  });

  it('trả trạng thái error khi API báo ok: false', async () => {
    let snapshot: SystemHealthSnapshot | undefined;
    bindSystemHealthEffect(
      {
        fetchHealth: async () =>
          ({ ok: false, dbLatencyMs: 0, environment: 'sit' }) as unknown as {
            ok: true;
            dbLatencyMs: number;
            environment: string;
          },
      },
      (next) => {
        snapshot = next;
      },
    );
    await flushAsync();
    expect(snapshot?.status).toBe('error');
    expect(snapshot?.errorMessage).toBeNull();
  });

  it('giữ thông điệp Error khi fetchHealth bị từ chối với Error', async () => {
    let snapshot: SystemHealthSnapshot | undefined;
    bindSystemHealthEffect({ fetchHealth: async () => Promise.reject(new Error('Network down')) }, (next) => {
      snapshot = next;
    });
    await flushAsync();
    expect(snapshot).toEqual({
      status: 'error',
      environment: '—',
      latencyLabel: '0.0 ms',
      errorMessage: 'Network down',
    });
  });

  it('fallback thông điệp mặc định khi lỗi không phải instance Error', async () => {
    let snapshot: SystemHealthSnapshot | undefined;
    bindSystemHealthEffect({ fetchHealth: async () => Promise.reject('boom') }, (next) => {
      snapshot = next;
    });
    await flushAsync();
    expect(snapshot?.errorMessage).toBe('Unable to reach VibeStage API');
  });

  it('bỏ qua cập nhật nếu đã cleanup trước khi promise resolve', async () => {
    const onCancelled = vi.fn();
    let resolveFetch!: (value: { ok: true; dbLatencyMs: number; environment: string }) => void;
    const cancel = bindSystemHealthEffect(
      {
        fetchHealth: () =>
          new Promise((resolve) => {
            resolveFetch = resolve;
          }),
      },
      onCancelled,
    );
    cancel();
    resolveFetch({ ok: true, dbLatencyMs: 1.0, environment: 'sit' });
    await flushAsync();
    expect(onCancelled).not.toHaveBeenCalled();
  });
});
