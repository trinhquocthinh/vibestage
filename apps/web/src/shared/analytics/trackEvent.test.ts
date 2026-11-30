import { PRODUCT_EVENT_NAME, type TrackProductEventsBodyDto } from '@vibestage/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface FakeBrowserEnv {
  readonly cookieWrites: string[];
  readonly setLocation: (pathAndSearch: string, protocol?: 'http:' | 'https:') => void;
  readonly triggerVisibilityHidden: () => void;
}

function installFakeBrowser(initialPath = '/', protocol: 'http:' | 'https:' = 'http:'): FakeBrowserEnv {
  const cookieJar = new Map<string, string>();
  const cookieWrites: string[] = [];
  const storage = new Map<string, string>();
  const visibilityListeners = new Set<() => void>();
  const location = { protocol, pathname: '/', search: '', origin: `${protocol}//vibestage.test` };

  const setLocation = (pathAndSearch: string, nextProtocol?: 'http:' | 'https:') => {
    if (nextProtocol) {
      location.protocol = nextProtocol;
      location.origin = `${nextProtocol}//vibestage.test`;
    }
    const parsed = new URL(pathAndSearch, `${location.protocol}//vibestage.test`);
    location.pathname = parsed.pathname;
    location.search = parsed.search;
  };
  setLocation(initialPath, protocol);

  const fakeDocument = {
    visibilityState: 'visible',
    get cookie(): string {
      return Array.from(cookieJar.entries(), ([k, v]) => `${k}=${v}`).join('; ');
    },
    set cookie(raw: string) {
      cookieWrites.push(raw);
      const firstPair = raw.split(';', 1)[0] ?? '';
      const sep = firstPair.indexOf('=');
      if (sep > 0) cookieJar.set(firstPair.slice(0, sep).trim(), firstPair.slice(sep + 1).trim());
    },
    addEventListener(event: string, listener: () => void) {
      if (event === 'visibilitychange') visibilityListeners.add(listener);
    },
  };
  const fakeSessionStorage = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
  };

  vi.stubGlobal('window', { location, sessionStorage: fakeSessionStorage });
  vi.stubGlobal('document', fakeDocument);
  vi.stubGlobal('sessionStorage', fakeSessionStorage);

  return {
    cookieWrites,
    setLocation,
    triggerVisibilityHidden: () => {
      fakeDocument.visibilityState = 'hidden';
      visibilityListeners.forEach((listener) => listener());
    },
  };
}

function readPostedBatches(fetchMock: ReturnType<typeof vi.fn>): TrackProductEventsBodyDto[] {
  return fetchMock.mock.calls.map((call) => {
    const init = call[1] as RequestInit | undefined;
    return JSON.parse(String(init?.body ?? '{}')) as TrackProductEventsBodyDto;
  });
}

async function loadTracker() {
  vi.resetModules();
  return import('./trackEvent.js');
}

describe('trackEvent & measurementSession (SPEC-017, BR-050, SC-2)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-29T12:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('xoay cookie vs_mid mỗi ngày UTC với đủ thuộc tính bảo mật và tái sử dụng trong cùng ngày', async () => {
    const env = installFakeBrowser('/?ref=badge', 'https:');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ accepted: 1 }), { status: 202 })),
    );
    const tracker = await loadTracker();

    vi.setSystemTime(new Date('2026-11-29T23:59:59.000Z'));
    tracker.trackPresetOpened('preset_3d_tilt');
    expect(env.cookieWrites).toHaveLength(1);
    expect(env.cookieWrites[0]).toMatch(
      /^vs_mid=2026-11-29_[0-9a-f]{32}; Path=\/; SameSite=Lax; Max-Age=86400; Secure$/,
    );
    expect(env.cookieWrites[0]).not.toContain('HttpOnly');

    tracker.trackFirstParamChanged('preset_3d_tilt');
    expect(env.cookieWrites).toHaveLength(1);

    vi.setSystemTime(new Date('2026-11-30T00:00:01.000Z'));
    tracker.trackSocialExportCommitted('preset_3d_tilt');
    expect(env.cookieWrites).toHaveLength(2);
    expect(env.cookieWrites[1]).toMatch(
      /^vs_mid=2026-11-30_[0-9a-f]{32}; Path=\/; SameSite=Lax; Max-Age=86400; Secure$/,
    );

    const httpEnv = installFakeBrowser('/', 'http:');
    const httpTracker = await loadTracker();
    httpTracker.trackPresetOpened('preset_3d_tilt');
    expect(httpEnv.cookieWrites[0]).toMatch(
      /^vs_mid=2026-11-30_[0-9a-f]{32}; Path=\/; SameSite=Lax; Max-Age=86400$/,
    );
  });

  it('chốt ref hợp lệ đầu phiên qua các lần chuyển route và loại bỏ ref chứa PII/ký tự lạ (BR-050)', async () => {
    const env = installFakeBrowser('/?ref=Badge', 'http:');
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ accepted: 1 }), { status: 202 }));
    vi.stubGlobal('fetch', fetchMock);
    const tracker = await loadTracker();

    expect(tracker.captureInitialReferral()).toBe('badge');
    env.setLocation('/studio/3d-tilt-card');
    expect(tracker.captureInitialReferral()).toBe('badge');
    env.setLocation('/studio/3d-tilt-card?ref=direct');
    expect(tracker.captureInitialReferral()).toBe('badge');

    tracker.trackEvent(PRODUCT_EVENT_NAME.SCENE_SAVED, { presetId: 'preset_3d_tilt' });
    expect(readPostedBatches(fetchMock)[0]?.events[0]?.props?.ref).toBe('badge');

    for (const badRef of ['user@gmail.com', '203.0.113.1', 'https://evil.test']) {
      installFakeBrowser(`/?ref=${encodeURIComponent(badRef)}`, 'http:');
      const cleanTracker = await loadTracker();
      expect(cleanTracker.captureInitialReferral()).toBeNull();
    }
  });

  it('đo elapsedMsSinceOpen chuẩn SC-2 và chỉ bắn param_changed_first đúng 1 lần cho mỗi lượt mở preset', async () => {
    installFakeBrowser('/?ref=badge', 'http:');
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ accepted: 3 }), { status: 202 }));
    vi.stubGlobal('fetch', fetchMock);
    const tracker = await loadTracker();

    const baseMs = Date.parse('2026-11-30T10:00:00.000Z');
    vi.setSystemTime(baseMs + 1_000);
    tracker.captureInitialReferral();
    tracker.trackPresetOpened('preset_3d_tilt');

    vi.setSystemTime(baseMs + 2_500);
    tracker.trackFirstParamChanged('preset_3d_tilt');
    vi.setSystemTime(baseMs + 3_000);
    tracker.trackFirstParamChanged('preset_3d_tilt');

    vi.setSystemTime(baseMs + 43_000);
    tracker.trackSocialExportCommitted('preset_3d_tilt');

    const sentEvents = readPostedBatches(fetchMock).flatMap((batch) => batch.events);
    expect(sentEvents.map((ev) => ev.name)).toEqual([
      PRODUCT_EVENT_NAME.PRESET_OPENED,
      PRODUCT_EVENT_NAME.PARAM_CHANGED_FIRST,
      PRODUCT_EVENT_NAME.SOCIAL_EXPORT_COMMITTED,
    ]);
    expect(sentEvents[1]?.props).toEqual({
      presetId: 'preset_3d_tilt',
      ref: 'badge',
      elapsedMsSinceOpen: 1_500,
    });
    expect(sentEvents[2]?.props).toEqual({
      presetId: 'preset_3d_tilt',
      ref: 'badge',
      elapsedMsSinceOpen: 42_000,
    });
  });

  it('gom lô tối đa 20 sự kiện (45 sự kiện -> 3 request: 20, 20, 5) và xả ngay khi tab ẩn', async () => {
    const env = installFakeBrowser('/', 'http:');
    const fetchMock = vi.fn(
      async (_u: string, _i?: RequestInit) => new Response('{"accepted":20}', { status: 202 }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const tracker = await loadTracker();

    for (let i = 0; i < 45; i += 1) {
      tracker.trackEvent(PRODUCT_EVENT_NAME.PRESET_OPENED, { presetId: `preset_${i}` });
    }
    env.triggerVisibilityHidden();

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(readPostedBatches(fetchMock).map((b) => b.events.length)).toEqual([20, 20, 5]);
    for (const [url, init] of fetchMock.mock.calls) {
      expect(url).toBe('/api/v1/events');
      expect(init?.method).toBe('POST');
      expect(init?.credentials).toBe('include');
      expect(init?.keepalive).toBe(true);
    }
  });

  it('nuốt lỗi an toàn không ném exception hay unhandledRejection khi fetch lỗi mạng hoặc trả 500/429', async () => {
    installFakeBrowser('/', 'http:');
    const rejections: unknown[] = [];
    const onUnhandled = (reason: unknown) => void rejections.push(reason);
    process.on('unhandledRejection', onUnhandled);

    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(new Response('Internal Error', { status: 500 }))
      .mockResolvedValueOnce(new Response('Too Many Requests', { status: 429 }));
    vi.stubGlobal('fetch', fetchMock);

    try {
      const tracker = await loadTracker();
      expect(() =>
        tracker.trackEvent(PRODUCT_EVENT_NAME.PRO_INTENT_CLICKED, { presetId: 'p1' }),
      ).not.toThrow();
      expect(() => tracker.trackEvent(PRODUCT_EVENT_NAME.SCENE_SAVED, { presetId: 'p1' })).not.toThrow();
      expect(() => tracker.trackSocialExportCommitted('p1')).not.toThrow();
      await Promise.resolve();
      await Promise.resolve();
      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(rejections).toHaveLength(0);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });
});
