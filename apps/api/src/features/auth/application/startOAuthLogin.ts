import { ERROR_CODE, type OAuthProvider } from '@vibestage/contracts';
import { AppError } from '@api/shared/errors/AppError.js';
import { signSignedToken } from '@api/shared/utils/crypto/hmacSign.js';
import { normalizeRedirectAfterLogin, OAUTH_STATE_TTL_MS } from '../domain/oauthCallbackPolicy.js';
import type { OAuthProviderGatewayPort } from './ports/authPorts.js';

export const OAUTH_PKCE_STATE_TOKEN_TAG = 'vibestage:oauth-pkce:v1';

export interface StartOAuthLoginInput {
  readonly provider: OAuthProvider;
  readonly redirectAfterLogin?: string | undefined;
  readonly sessionSecret: string;
}

export interface StartOAuthLoginDeps {
  readonly gateway: OAuthProviderGatewayPort;
  readonly now?: () => number;
}

export interface StartOAuthLoginOutput {
  readonly authorizeUrl: string;
  readonly stateCookieValue: string;
}

// Khởi tạo phiên OAuth PKCE: kiểm tra đường dẫn quay lại, sinh state/code_verifier và ký cookie ngắn hạn.
export async function startOAuthLogin(
  input: StartOAuthLoginInput,
  deps: StartOAuthLoginDeps,
): Promise<StartOAuthLoginOutput> {
  const redirectAfterLogin = normalizeRedirectAfterLogin(input.redirectAfterLogin);
  if (redirectAfterLogin === null) {
    throw new AppError(ERROR_CODE.ERR_BAD_REQUEST, 400, 'Invalid post-login redirect path.');
  }

  const nowMs = deps.now ? deps.now() : Date.now();
  const { state, codeVerifier } = deps.gateway.generatePkcePair();
  const authorizeUrl = deps.gateway.createAuthorizationUrl({
    provider: input.provider,
    state,
    codeVerifier,
  });

  const payloadJson = JSON.stringify({
    provider: input.provider,
    state,
    codeVerifier,
    redirectAfterLogin,
    expiresAtMs: nowMs + OAUTH_STATE_TTL_MS,
  });
  const stateCookieValue = await signSignedToken(
    input.sessionSecret,
    OAUTH_PKCE_STATE_TOKEN_TAG,
    payloadJson,
  );

  return { authorizeUrl, stateCookieValue };
}
