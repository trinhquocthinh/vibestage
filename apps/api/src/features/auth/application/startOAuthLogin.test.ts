import { ERROR_CODE, OAUTH_PROVIDER } from '@vibestage/contracts';
import { describe, expect, it, vi } from 'vitest';
import { verifySignedToken } from '@api/shared/utils/crypto/hmacSign.js';
import type { OAuthProviderGatewayPort } from './ports/authPorts.js';
import { startOAuthLogin } from './startOAuthLogin.js';

const SECRET = 'test-session-secret-0123456789abcdef';

function createMockGateway(): OAuthProviderGatewayPort {
  return {
    generatePkcePair: () => ({ state: 'state_abc', codeVerifier: 'verifier_xyz' }),
    createAuthorizationUrl: ({ provider, state }) =>
      `https://oauth.example/${provider}/authorize?state=${state}`,
    exchangeCodeForProfile: vi.fn(),
  };
}

describe('startOAuthLogin (E3-S1-T1)', () => {
  it('sinh cặp state/PKCE, ký cookie vs_oauth_state ngắn hạn và trả authorizeUrl', async () => {
    const nowMs = 1_764_500_000_000;
    const result = await startOAuthLogin(
      {
        provider: OAUTH_PROVIDER.GOOGLE,
        redirectAfterLogin: '/studio/preset_3d_tilt',
        sessionSecret: SECRET,
      },
      { gateway: createMockGateway(), now: () => nowMs },
    );

    expect(result.authorizeUrl).toBe('https://oauth.example/google/authorize?state=state_abc');
    const verified = await verifySignedToken(SECRET, 'vibestage:oauth-pkce:v1', result.stateCookieValue);
    expect(verified).not.toBeNull();
    expect(JSON.parse(verified!)).toEqual({
      provider: 'google',
      state: 'state_abc',
      codeVerifier: 'verifier_xyz',
      redirectAfterLogin: '/studio/preset_3d_tilt',
      expiresAtMs: nowMs + 10 * 60 * 1000,
    });
  });

  it('từ chối redirectAfterLogin chuyển hướng mở với 400 ERR_BAD_REQUEST', async () => {
    await expect(
      startOAuthLogin(
        {
          provider: OAUTH_PROVIDER.GITHUB,
          redirectAfterLogin: 'https://evil.example',
          sessionSecret: SECRET,
        },
        { gateway: createMockGateway() },
      ),
    ).rejects.toMatchObject({
      code: ERROR_CODE.ERR_BAD_REQUEST,
      httpStatus: 400,
    });
  });
});
