import { describe, expect, it } from 'vitest';
import { evaluateCallbackAccountAccess, normalizeRedirectAfterLogin } from './oauthCallbackPolicy.js';

describe('oauthCallbackPolicy (E3-S1-T1, TS §5.1)', () => {
  it('chuẩn hóa redirectAfterLogin nội bộ hợp lệ và chặn đường dẫn chuyển hướng mở', () => {
    expect(normalizeRedirectAfterLogin(undefined)).toBe('/');
    expect(normalizeRedirectAfterLogin('')).toBe('/');
    expect(normalizeRedirectAfterLogin('/studio/preset_3d_tilt?ref=badge#preview')).toBe(
      '/studio/preset_3d_tilt?ref=badge#preview',
    );
    expect(normalizeRedirectAfterLogin('/login?next=https://example.com')).toBe(
      '/login?next=https://example.com',
    );

    expect(normalizeRedirectAfterLogin('https://evil.example/phish')).toBeNull();
    expect(normalizeRedirectAfterLogin('//evil.example/phish')).toBeNull();
    expect(normalizeRedirectAfterLogin('/\\evil.example')).toBeNull();
    expect(normalizeRedirectAfterLogin('/javascript:alert(1)')).toBeNull();
    expect(normalizeRedirectAfterLogin('/studio\r\nSet-Cookie: evil=1')).toBeNull();
    expect(normalizeRedirectAfterLogin(`/${'x'.repeat(256)}`)).toBeNull();
  });

  it('quyết định quyền truy cập callback theo danh tính bị chặn và trạng thái tài khoản', () => {
    expect(evaluateCallbackAccountAccess({ isIdentityBlocked: true, existingAccountStatus: 'active' })).toBe(
      'deny_suspended',
    );
    expect(evaluateCallbackAccountAccess({ isIdentityBlocked: true, existingAccountStatus: null })).toBe(
      'deny_suspended',
    );
    expect(
      evaluateCallbackAccountAccess({ isIdentityBlocked: false, existingAccountStatus: 'suspended' }),
    ).toBe('deny_suspended');
    expect(evaluateCallbackAccountAccess({ isIdentityBlocked: false, existingAccountStatus: 'active' })).toBe(
      'allow_existing',
    );
    expect(evaluateCallbackAccountAccess({ isIdentityBlocked: false, existingAccountStatus: null })).toBe(
      'require_terms_onboarding',
    );
  });
});
