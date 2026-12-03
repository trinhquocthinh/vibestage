import { describe, expect, it } from 'vitest';
import {
  isSafeOAuthAuthorizeUrl,
  parseTransientDraftPayload,
  resolveAuthErrorBanner,
  resolveGuestBackToStudioPath,
  resolvePostAuthStudioPath,
} from './authOnboardingPolicy.js';

describe('authOnboardingPolicy (E3-S1-T2b, SPEC-003, DC §5 S7)', () => {
  it('chặn open redirect // hoặc external URL và tránh vòng lặp /login, /onboarding/terms', () => {
    expect(resolvePostAuthStudioPath('/studio/3d-tilt-card', '3d-tilt-card')).toBe('/studio/3d-tilt-card');
    expect(resolvePostAuthStudioPath('//evil.example/phish', '3d-tilt-card')).toBe('/studio/3d-tilt-card');
    expect(resolvePostAuthStudioPath('https://evil.example/steal', '3d-tilt-card')).toBe(
      '/studio/3d-tilt-card',
    );
    expect(resolvePostAuthStudioPath('/\\evil.example', null)).toBe('/studio');
    expect(resolvePostAuthStudioPath('/login?next=/studio', '3d-tilt-card')).toBe('/studio/3d-tilt-card');
    expect(resolvePostAuthStudioPath('/onboarding/terms', null)).toBe('/studio');
  });

  it('đẩy nút Back to Studio trên /login về /studio khi next là /settings hoặc /builder để tránh vòng lặp redirect', () => {
    expect(resolveGuestBackToStudioPath('/settings')).toBe('/studio');
    expect(resolveGuestBackToStudioPath('/settings?lang=vi')).toBe('/studio');
    expect(resolveGuestBackToStudioPath('/builder')).toBe('/studio');
    expect(resolveGuestBackToStudioPath('/builder?tab=blocks')).toBe('/studio');
    expect(resolveGuestBackToStudioPath('/studio/3d-tilt-card')).toBe('/studio/3d-tilt-card');
  });

  it('phân tích transientDraft hợp lệ trong TTL 24h và loại bỏ JSON hỏng, quá hạn hoặc sai kiểu', () => {
    const nowMs = 1_764_500_000_000;
    const valid = parseTransientDraftPayload(
      JSON.stringify({
        presetId: 'preset_3d_tilt',
        presetSlug: '3d-tilt-card',
        presetName: '3D Glass Tilt Card',
        presetTier: 'free',
        title: 'My Draft',
        parameters: { headline: 'Hello', lightIntensity: 0.9 },
        savedAtMs: nowMs - 60_000,
      }),
      nowMs,
    );
    expect(valid).toEqual({
      presetId: 'preset_3d_tilt',
      presetSlug: '3d-tilt-card',
      presetName: '3D Glass Tilt Card',
      presetTier: 'free',
      title: 'My Draft',
      parameters: { headline: 'Hello', lightIntensity: 0.9 },
      savedAtMs: nowMs - 60_000,
    });

    expect(parseTransientDraftPayload(null, nowMs)).toBeNull();
    expect(parseTransientDraftPayload('{bad-json', nowMs)).toBeNull();
    expect(
      parseTransientDraftPayload(
        JSON.stringify({
          presetId: 'preset_3d_tilt',
          presetSlug: '3d-tilt-card',
          presetName: '3D Glass Tilt Card',
          presetTier: 'free',
          title: 'Expired',
          parameters: {},
          savedAtMs: nowMs - 25 * 60 * 60 * 1000,
        }),
        nowMs,
      ),
    ).toBeNull();
    expect(
      parseTransientDraftPayload(
        JSON.stringify({
          presetId: 'preset_3d_tilt',
          presetSlug: '3d-tilt-card',
          presetName: '3D Glass Tilt Card',
          presetTier: 'enterprise',
          title: 'Bad Tier',
          parameters: {},
          savedAtMs: nowMs,
        }),
        nowMs,
      ),
    ).toBeNull();
  });

  it('ánh xạ mã lỗi OAuth / đăng ký sang thông báo banner thân thiện và giữ mã ERR_* rõ ràng', () => {
    expect(resolveAuthErrorBanner('oauth_cancelled')?.code).toBe('oauth_cancelled');
    expect(resolveAuthErrorBanner('ERR_ACCOUNT_SUSPENDED')?.code).toBe('ERR_ACCOUNT_SUSPENDED');
    expect(resolveAuthErrorBanner('ERR_TERMS_NOT_ACCEPTED')?.code).toBe('ERR_TERMS_NOT_ACCEPTED');
    expect(resolveAuthErrorBanner('ERR_INVALID_SCENE_PARAMETER')?.code).toBe('ERR_INVALID_SCENE_PARAMETER');
    expect(resolveAuthErrorBanner('')).toBeNull();
    expect(resolveAuthErrorBanner(null)).toBeNull();
  });

  it('chỉ chấp nhận URL OAuth https hoặc http cục bộ và chặn javascript:/data:', () => {
    expect(isSafeOAuthAuthorizeUrl('https://github.com/login/oauth/authorize')).toBe(true);
    expect(isSafeOAuthAuthorizeUrl('http://127.0.0.1:4174/onboarding/terms')).toBe(true);
    expect(isSafeOAuthAuthorizeUrl('http://localhost:5173/onboarding/terms')).toBe(true);
    expect(isSafeOAuthAuthorizeUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeOAuthAuthorizeUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeOAuthAuthorizeUrl('http://evil.example/oauth')).toBe(false);
    expect(isSafeOAuthAuthorizeUrl('not-a-url')).toBe(false);
  });
});
