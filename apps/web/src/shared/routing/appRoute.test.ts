import { describe, expect, it, vi } from 'vitest';
import {
  buildStudioPresetPath,
  navigateToAppRoute,
  parseAppRoute,
  readCurrentAppRoute,
  readCurrentLocationSearch,
} from './appRoute.js';

describe('appRoute', () => {
  it('phân tích đúng các route S1 (/), S2 (/studio, /studio/:presetRef, /scenes/:sceneId) và /status', () => {
    expect(parseAppRoute('/')).toEqual({ kind: 'catalog' });
    expect(parseAppRoute('')).toEqual({ kind: 'catalog' });
    expect(parseAppRoute('/unknown-path')).toEqual({ kind: 'catalog' });

    expect(parseAppRoute('/studio')).toEqual({ kind: 'studio', presetRef: null, sceneId: null });
    expect(parseAppRoute('/studio/')).toEqual({ kind: 'studio', presetRef: null, sceneId: null });
    expect(parseAppRoute('/studio/3d-tilt-card')).toEqual({
      kind: 'studio',
      presetRef: '3d-tilt-card',
      sceneId: null,
    });
    expect(parseAppRoute('/studio/preset_win95_card/')).toEqual({
      kind: 'studio',
      presetRef: 'preset_win95_card',
      sceneId: null,
    });
    expect(parseAppRoute('/scenes/scn_01?tab=export')).toEqual({
      kind: 'studio',
      presetRef: null,
      sceneId: 'scn_01',
    });

    expect(parseAppRoute('/status')).toEqual({ kind: 'status' });
    expect(parseAppRoute('/status/health')).toEqual({ kind: 'status' });
    expect(parseAppRoute('/login')).toEqual({ kind: 'login' });
    expect(parseAppRoute('/login/callback')).toEqual({ kind: 'login' });
    expect(parseAppRoute('/onboarding/terms')).toEqual({ kind: 'onboarding_terms' });
    expect(parseAppRoute('/builder')).toEqual({ kind: 'builder' });
    expect(parseAppRoute('/builder/')).toEqual({ kind: 'builder' });
    expect(parseAppRoute('/stages/minh-design')).toEqual({ kind: 'public_stage', handle: 'minh-design' });
    expect(parseAppRoute('/stages/minh-design/')).toEqual({ kind: 'public_stage', handle: 'minh-design' });
    expect(parseAppRoute('/stages')).toEqual({ kind: 'public_stage', handle: '' });
    expect(parseAppRoute('/stages/')).toEqual({ kind: 'public_stage', handle: '' });
    expect(parseAppRoute('/stages/a/b')).toEqual({ kind: 'public_stage', handle: '' });

    expect(parseAppRoute('/legal')).toEqual({ kind: 'legal', slug: null });
    expect(parseAppRoute('/legal/')).toEqual({ kind: 'legal', slug: null });
    expect(parseAppRoute('/legal/terms')).toEqual({ kind: 'legal', slug: 'terms' });
    expect(parseAppRoute('/terms')).toEqual({ kind: 'legal', slug: 'terms' });
    expect(parseAppRoute('/legal/privacy')).toEqual({ kind: 'legal', slug: 'privacy' });
    expect(parseAppRoute('/privacy/')).toEqual({ kind: 'legal', slug: 'privacy' });
    expect(parseAppRoute('/legal/license')).toEqual({ kind: 'legal', slug: 'license' });
    expect(parseAppRoute('/legal/dmca')).toEqual({ kind: 'legal', slug: 'dmca' });
    expect(parseAppRoute('/legal/refund')).toEqual({ kind: 'legal', slug: 'refund' });
    expect(parseAppRoute('/legal/unknown')).toEqual({ kind: 'legal', slug: 'unknown' });
    expect(parseAppRoute('/legal/a/b')).toEqual({ kind: 'legal', slug: 'a/b' });
  });

  it('readCurrentLocationSearch trả chuỗi rỗng trên môi trường Node không có window', () => {
    expect(readCurrentLocationSearch()).toBe('');
  });

  it('tạo đường dẫn studio an toàn theo slug hoặc id', () => {
    expect(buildStudioPresetPath('3d-tilt-card')).toBe('/studio/3d-tilt-card');
    expect(buildStudioPresetPath('3d cube')).toBe('/studio/3d%20cube');
  });

  it('readCurrentAppRoute trả catalog trên môi trường Node không có window', () => {
    expect(readCurrentAppRoute()).toEqual({ kind: 'catalog' });
  });

  it('navigateToAppRoute dùng history.pushState và phát PopStateEvent không reload trang', () => {
    const pushState = vi.fn();
    const dispatchEvent = vi.fn();
    const fakeWindow = {
      location: { pathname: '/' },
      history: { pushState },
      dispatchEvent,
    };
    const fakePopState = class FakePopStateEvent {
      readonly type: string;
      constructor(type: string) {
        this.type = type;
      }
    };

    vi.stubGlobal('window', fakeWindow);
    vi.stubGlobal('PopStateEvent', fakePopState);
    try {
      navigateToAppRoute('/studio/3d-tilt-card?tab=export#top');
      expect(pushState).toHaveBeenCalledWith({}, '', '/studio/3d-tilt-card?tab=export#top');
      expect(dispatchEvent).toHaveBeenCalledTimes(1);
      expect(dispatchEvent.mock.calls[0]?.[0]).toBeInstanceOf(fakePopState);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('navigateToAppRoute chặn protocol-relative và external scheme về / để chống open redirect', () => {
    const pushState = vi.fn();
    const dispatchEvent = vi.fn();
    const fakeWindow = {
      location: { pathname: '/studio/3d-tilt-card', search: '', hash: '' },
      history: { pushState },
      dispatchEvent,
    };
    const fakePopState = class FakePopStateEvent {
      readonly type: string;
      constructor(type: string) {
        this.type = type;
      }
    };

    const maliciousPaths = [
      '//evil.com/phish',
      '/\\evil.com/phish',
      '\\evil.com',
      'javascript:alert(1)',
      'data:text/html,xss',
      'https://evil.com/path',
      '  \u0000//evil.com/ctrl\n',
    ];

    vi.stubGlobal('window', fakeWindow);
    vi.stubGlobal('PopStateEvent', fakePopState);
    try {
      for (const badPath of maliciousPaths) {
        pushState.mockClear();
        navigateToAppRoute(badPath);
        expect(pushState).toHaveBeenCalledWith({}, '', '/');
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
