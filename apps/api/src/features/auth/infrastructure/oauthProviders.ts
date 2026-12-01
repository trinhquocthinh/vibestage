import { ERROR_CODE, OAUTH_PROVIDER, type OAuthProvider } from '@vibestage/contracts';
import { generateCodeVerifier, generateState, GitHub, Google } from 'arctic';
import { AppError } from '@api/shared/errors/AppError.js';
import type { OAuthProviderGatewayPort, VerifiedOAuthProfile } from '../application/ports/authPorts.js';

interface OAuthProviderEnv {
  readonly ENVIRONMENT: string;
  readonly APP_PUBLIC_ORIGIN: string;
  readonly GITHUB_CLIENT_ID?: unknown;
  readonly GITHUB_CLIENT_SECRET?: unknown;
  readonly GOOGLE_CLIENT_ID?: unknown;
  readonly GOOGLE_CLIENT_SECRET?: unknown;
}

interface GitHubUserJson {
  readonly id?: unknown;
  readonly name?: unknown;
  readonly login?: unknown;
  readonly avatar_url?: unknown;
}

interface GitHubEmailJson {
  readonly email?: unknown;
  readonly primary?: unknown;
  readonly verified?: unknown;
}

interface GoogleUserInfoJson {
  readonly sub?: unknown;
  readonly email?: unknown;
  readonly email_verified?: unknown;
  readonly name?: unknown;
  readonly picture?: unknown;
}

const GITHUB_SCOPES = ['read:user', 'user:email'];
const GOOGLE_SCOPES = ['openid', 'profile', 'email'];

function readCredential(raw: unknown, localFallback: string, environment: string): string {
  if (typeof raw === 'string' && raw.trim().length > 0) {
    return raw.trim();
  }
  if (environment === 'local') {
    return localFallback;
  }
  throw new AppError(ERROR_CODE.ERR_INTERNAL, 500, 'OAuth provider credentials are not configured.');
}

function buildCallbackUri(appOrigin: string, provider: OAuthProvider): string {
  return `${appOrigin.replace(/\/+$/u, '')}/api/v1/auth/oauth/${provider}/callback`;
}

function createGitHubClient(env: OAuthProviderEnv): GitHub {
  const clientId = readCredential(env.GITHUB_CLIENT_ID, 'local-github-client-id', env.ENVIRONMENT);
  const clientSecret = readCredential(
    env.GITHUB_CLIENT_SECRET,
    'local-github-client-secret',
    env.ENVIRONMENT,
  );
  return new GitHub(clientId, clientSecret, buildCallbackUri(env.APP_PUBLIC_ORIGIN, OAUTH_PROVIDER.GITHUB));
}

function createGoogleClient(env: OAuthProviderEnv): Google {
  const clientId = readCredential(env.GOOGLE_CLIENT_ID, 'local-google-client-id', env.ENVIRONMENT);
  const clientSecret = readCredential(
    env.GOOGLE_CLIENT_SECRET,
    'local-google-client-secret',
    env.ENVIRONMENT,
  );
  return new Google(clientId, clientSecret, buildCallbackUri(env.APP_PUBLIC_ORIGIN, OAUTH_PROVIDER.GOOGLE));
}

async function fetchGitHubProfile(accessToken: string): Promise<VerifiedOAuthProfile> {
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'VibeStage-Worker',
  };
  const [userRes, emailsRes] = await Promise.all([
    fetch('https://api.github.com/user', { headers }),
    fetch('https://api.github.com/user/emails', { headers }),
  ]);
  if (!userRes.ok || !emailsRes.ok) {
    throw new Error('Failed to fetch GitHub profile.');
  }

  const user = (await userRes.json()) as GitHubUserJson;
  const emailsPayload = (await emailsRes.json()) as unknown;
  const emails = Array.isArray(emailsPayload) ? (emailsPayload as GitHubEmailJson[]) : [];
  const subject =
    typeof user.id === 'number' || (typeof user.id === 'string' && user.id.length > 0) ? String(user.id) : '';
  const verifiedEmail =
    emails.find((entry) => entry.verified === true && entry.primary === true) ??
    emails.find((entry) => entry.verified === true);
  const normalizedEmail =
    typeof verifiedEmail?.email === 'string' ? verifiedEmail.email.trim().toLowerCase() : '';
  if (!subject || normalizedEmail.length === 0 || !normalizedEmail.includes('@')) {
    throw new Error('GitHub account lacks a verified email.');
  }

  const displayName =
    typeof user.name === 'string' && user.name.trim().length > 0
      ? user.name.trim()
      : typeof user.login === 'string' && user.login.trim().length > 0
        ? user.login.trim()
        : (normalizedEmail.split('@')[0] ?? 'Creator');
  const avatarUrl =
    typeof user.avatar_url === 'string' && user.avatar_url.length > 0 ? user.avatar_url : null;

  return {
    provider: OAUTH_PROVIDER.GITHUB,
    providerSubject: subject,
    email: normalizedEmail,
    displayName,
    avatarUrl,
  };
}

async function fetchGoogleProfile(accessToken: string): Promise<VerifiedOAuthProfile> {
  const res = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error('Failed to fetch Google userinfo.');
  }
  const user = (await res.json()) as GoogleUserInfoJson;
  const normalizedEmail = typeof user.email === 'string' ? user.email.trim().toLowerCase() : '';
  if (
    typeof user.sub !== 'string' ||
    user.sub.length === 0 ||
    normalizedEmail.length === 0 ||
    !normalizedEmail.includes('@') ||
    user.email_verified !== true
  ) {
    throw new Error('Google account lacks a verified email.');
  }

  const displayName =
    typeof user.name === 'string' && user.name.trim().length > 0
      ? user.name.trim()
      : (normalizedEmail.split('@')[0] ?? 'Creator');
  const avatarUrl = typeof user.picture === 'string' && user.picture.length > 0 ? user.picture : null;

  return {
    provider: OAUTH_PROVIDER.GOOGLE,
    providerSubject: user.sub,
    email: normalizedEmail,
    displayName,
    avatarUrl,
  };
}

// Adapter Arctic OAuth 2.0 PKCE cho GitHub và Google (05-tech-spec §5.1).
export function createArcticOAuthGateway(env: OAuthProviderEnv): OAuthProviderGatewayPort {
  return {
    generatePkcePair() {
      return { state: generateState(), codeVerifier: generateCodeVerifier() };
    },
    createAuthorizationUrl({ provider, state, codeVerifier }) {
      if (provider === OAUTH_PROVIDER.GITHUB) {
        return createGitHubClient(env).createAuthorizationURL(state, GITHUB_SCOPES).toString();
      }
      return createGoogleClient(env).createAuthorizationURL(state, codeVerifier, GOOGLE_SCOPES).toString();
    },
    async exchangeCodeForProfile({ provider, code, codeVerifier }) {
      if (provider === OAUTH_PROVIDER.GITHUB) {
        const tokens = await createGitHubClient(env).validateAuthorizationCode(code);
        return fetchGitHubProfile(tokens.accessToken());
      }
      const tokens = await createGoogleClient(env).validateAuthorizationCode(code, codeVerifier);
      return fetchGoogleProfile(tokens.accessToken());
    },
  };
}
