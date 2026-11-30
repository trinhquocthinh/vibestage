import { describe, expect, it } from 'vitest';
import {
  OAUTH_PROVIDER,
  OAuthProviderParamSchema,
  OAuthProviderSchema,
  StartOAuthLoginBodySchema,
  StartOAuthLoginResponseSchema,
} from '../index.js';

describe('Lược đồ hợp đồng OAuth PKCE Start (TS §4 & §5.1)', () => {
  it('chỉ chấp nhận provider github hoặc google và từ chối provider ngoài danh mục', () => {
    expect(OAuthProviderSchema.parse(OAUTH_PROVIDER.GITHUB)).toBe('github');
    expect(OAuthProviderSchema.parse(OAUTH_PROVIDER.GOOGLE)).toBe('google');
    expect(OAuthProviderParamSchema.safeParse({ provider: 'github' }).success).toBe(true);
    expect(OAuthProviderParamSchema.safeParse({ provider: 'facebook' }).success).toBe(false);
  });

  it('giới hạn redirectAfterLogin tối đa 256 ký tự và kiểm URL authorizeUrl hợp lệ', () => {
    expect(StartOAuthLoginBodySchema.safeParse({}).success).toBe(true);
    expect(
      StartOAuthLoginBodySchema.safeParse({ redirectAfterLogin: '/studio/preset_3d_tilt' }).success,
    ).toBe(true);
    expect(StartOAuthLoginBodySchema.safeParse({ redirectAfterLogin: `/${'a'.repeat(256)}` }).success).toBe(
      false,
    );

    expect(
      StartOAuthLoginResponseSchema.safeParse({
        authorizeUrl: 'https://github.com/login/oauth/authorize?client_id=abc',
      }).success,
    ).toBe(true);
    expect(StartOAuthLoginResponseSchema.safeParse({ authorizeUrl: 'not-a-url' }).success).toBe(false);
  });
});
