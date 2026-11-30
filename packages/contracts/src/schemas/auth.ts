import { z } from 'zod';

// Danh mục nhà cung cấp OAuth 2.0 PKCE được hỗ trợ cho thành viên (05-tech-spec §5.1).
export const OAUTH_PROVIDER = {
  GITHUB: 'github',
  GOOGLE: 'google',
} as const;

export type OAuthProvider = (typeof OAUTH_PROVIDER)[keyof typeof OAUTH_PROVIDER];

export const OAuthProviderSchema = z.enum([OAUTH_PROVIDER.GITHUB, OAUTH_PROVIDER.GOOGLE]);

export const OAuthProviderParamSchema = z.object({
  provider: OAuthProviderSchema,
});

export const StartOAuthLoginBodySchema = z.object({
  redirectAfterLogin: z.string().max(256).optional(),
});

export type StartOAuthLoginBodyDto = z.infer<typeof StartOAuthLoginBodySchema>;

export const StartOAuthLoginResponseSchema = z.object({
  authorizeUrl: z.string().url(),
});

export type StartOAuthLoginResponseDto = z.infer<typeof StartOAuthLoginResponseSchema>;
