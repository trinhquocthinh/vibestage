import { ERROR_CODE } from '@vibestage/contracts';
import type { MiddlewareHandler } from 'hono';
import type { ApiBindings } from '@api/features/health/presentation/healthRoutes.js';
import { parseCookieValue, SESSION_COOKIE_NAME } from '../auth/hashSessionToken.js';
import { AppError } from '../errors/AppError.js';

export interface AdminIdentity {
  readonly email: string;
}

export interface AccessJwtVerifier {
  verify(params: {
    readonly token: string;
    readonly teamDomain: string;
    readonly expectedAud: string;
  }): Promise<AdminIdentity>;
}

interface AdminAuthEnv extends Env {
  readonly ADMIN_EMAILS?: unknown;
}

const CF_ACCESS_HEADER_NAME = 'cf-access-jwt-assertion';
const CF_ACCESS_COOKIE_NAME = 'CF_Authorization';

function createInvalidAccessJwtError(): AppError {
  return new AppError(
    ERROR_CODE.ERR_ACCESS_JWT_INVALID,
    401,
    'Administrator access token is missing or invalid.',
  );
}

function createForbiddenAdminOnlyError(): AppError {
  return new AppError(
    ERROR_CODE.ERR_FORBIDDEN_ADMIN_ONLY,
    403,
    'Administrator privileges are required for this action.',
  );
}

function extractAccessJwt(headerToken: string | undefined, cookieHeader: string | undefined): string | null {
  if (headerToken !== undefined) {
    const fromHeader = headerToken.trim();
    if (fromHeader.length === 0) {
      throw createInvalidAccessJwtError();
    }
    return fromHeader;
  }
  const fromCookie = parseCookieValue(cookieHeader, CF_ACCESS_COOKIE_NAME)?.trim();
  return fromCookie && fromCookie.length > 0 ? fromCookie : null;
}

function parseAdminEmailAllowlist(raw: unknown): ReadonlySet<string> {
  if (typeof raw !== 'string') {
    return new Set();
  }
  const entries = raw
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter((item) => item.length > 0);
  return new Set(entries);
}

async function verifyAccessIdentity(
  verifier: AccessJwtVerifier,
  token: string,
  env: AdminAuthEnv,
): Promise<AdminIdentity> {
  try {
    return await verifier.verify({
      token,
      teamDomain: typeof env.CF_ACCESS_TEAM_DOMAIN === 'string' ? env.CF_ACCESS_TEAM_DOMAIN : '',
      expectedAud: typeof env.CF_ACCESS_AUD === 'string' ? env.CF_ACCESS_AUD : '',
    });
  } catch (error: unknown) {
    if (error instanceof AppError && error.code === ERROR_CODE.ERR_ACCESS_JWT_INVALID) {
      throw error;
    }
    throw createInvalidAccessJwtError();
  }
}

// Middleware bảo vệ /api/v1/admin/* bằng JWT Cloudflare Access và danh sách ADMIN_EMAILS (TC-052, TC-067, TS §5.1).
export function createAdminAuthMiddleware(verifier: AccessJwtVerifier): MiddlewareHandler<ApiBindings> {
  return async (c, next) => {
    c.header('Cache-Control', 'no-store');

    const cookieHeader = c.req.header('cookie');
    const accessToken = extractAccessJwt(c.req.header(CF_ACCESS_HEADER_NAME), cookieHeader);

    if (!accessToken) {
      const userSessionToken = parseCookieValue(cookieHeader, SESSION_COOKIE_NAME)?.trim();
      if (userSessionToken && userSessionToken.length > 0) {
        throw createForbiddenAdminOnlyError();
      }
      throw createInvalidAccessJwtError();
    }

    const env = c.env as AdminAuthEnv;
    const identity = await verifyAccessIdentity(verifier, accessToken, env);
    const normalizedEmail = identity.email.trim().toLowerCase();
    const allowlist = parseAdminEmailAllowlist(env.ADMIN_EMAILS);

    if (allowlist.size === 0 || !allowlist.has(normalizedEmail)) {
      throw createForbiddenAdminOnlyError();
    }

    c.set('admin', { email: normalizedEmail });
    await next();
  };
}
