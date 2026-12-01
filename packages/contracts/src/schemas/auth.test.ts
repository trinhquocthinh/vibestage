import { describe, expect, it } from 'vitest';
import {
  AuthSessionResponseSchema,
  CompleteRegistrationBodySchema,
  CompleteRegistrationResponseSchema,
  ERROR_CODE,
  OAUTH_PROVIDER,
  OAuthProviderParamSchema,
  OAuthProviderSchema,
  StartOAuthLoginBodySchema,
  StartOAuthLoginResponseSchema,
} from '../index.js';

describe('Lược đồ hợp đồng OAuth PKCE & Đăng ký (TS §4 & §5.1, SPEC-003)', () => {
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

  it('cho phép acceptedTerms=false và parameters sai miền đi qua Zod để tầng nghiệp vụ trả đúng mã 422', () => {
    const parsed = CompleteRegistrationBodySchema.parse({
      acceptedTerms: false,
      transientDraft: {
        presetId: 'preset_3d_tilt',
        title: '  My Tilt  ',
        parameters: { lightIntensity: 999 },
      },
    });
    expect(parsed.acceptedTerms).toBe(false);
    expect(parsed.transientDraft?.title).toBe('My Tilt');

    expect(
      CompleteRegistrationResponseSchema.safeParse({
        user: {
          id: 'usr_1',
          email: 'minh@studio.example',
          displayName: 'Minh',
          avatarUrl: null,
          subscriptionPlan: 'free',
          preferredLocale: 'en',
          createdAt: '2026-11-30T00:00:00.000Z',
        },
        promotedScene: null,
        draftPromotionWarning: ERROR_CODE.ERR_PRO_PLAN_REQUIRED,
      }).success,
    ).toBe(true);

    expect(
      AuthSessionResponseSchema.safeParse({
        authenticated: false,
        user: null,
        pendingRegistration: {
          provider: 'github',
          email: 'minh@studio.example',
          displayName: 'Minh',
          avatarUrl: null,
          redirectAfterLogin: '/studio/preset_3d_tilt',
        },
      }).success,
    ).toBe(true);
  });
});
