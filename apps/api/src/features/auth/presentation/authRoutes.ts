import { createRoute, z, type OpenAPIHono } from '@hono/zod-openapi';
import {
  ERROR_CODE,
  ErrorEnvelopeSchema,
  OAuthProviderParamSchema,
  StartOAuthLoginBodySchema,
  StartOAuthLoginResponseSchema,
} from '@vibestage/contracts';
import type { ApiBindings } from '@api/features/health/presentation/healthRoutes.js';
import { parseCookieValue, SESSION_COOKIE_NAME } from '@api/shared/auth/hashSessionToken.js';
import { resolveSessionSecret } from '@api/shared/env/resolveSessionSecret.js';
import { AppError } from '@api/shared/errors/AppError.js';
import { handleOAuthCallback } from '../application/handleOAuthCallback.js';
import { logoutSession } from '../application/logoutSession.js';
import { startOAuthLogin } from '../application/startOAuthLogin.js';
import { createDrizzleSessionRepository } from '../infrastructure/drizzleSessionRepository.js';
import { createArcticOAuthGateway } from '../infrastructure/oauthProviders.js';

const OAUTH_STATE_COOKIE_NAME = 'vs_oauth_state';
const PENDING_OAUTH_COOKIE_NAME = 'vs_pending_oauth';
const THIRTY_DAYS_SECONDS = 30 * 24 * 60 * 60;
const TEN_MINUTES_SECONDS = 10 * 60;
const FIFTEEN_MINUTES_SECONDS = 15 * 60;

const ERROR_RESPONSE = {
  description: 'Standard API error envelope',
  content: { 'application/json': { schema: ErrorEnvelopeSchema } },
};

const OAuthCallbackQuerySchema = z.object({
  code: z.string().optional(),
  state: z.string().optional(),
  error: z.string().optional(),
});

const startOAuthRoute = createRoute({
  method: 'post',
  path: '/api/v1/auth/oauth/{provider}/start',
  request: {
    params: OAuthProviderParamSchema,
    body: {
      required: false,
      content: { 'application/json': { schema: StartOAuthLoginBodySchema } },
    },
  },
  responses: {
    200: {
      description: 'OAuth 2.0 PKCE authorize URL',
      content: { 'application/json': { schema: StartOAuthLoginResponseSchema } },
    },
    400: ERROR_RESPONSE,
    403: ERROR_RESPONSE,
    500: ERROR_RESPONSE,
  },
});

const oauthCallbackRoute = createRoute({
  method: 'get',
  path: '/api/v1/auth/oauth/{provider}/callback',
  request: { params: OAuthProviderParamSchema, query: OAuthCallbackQuerySchema },
  responses: {
    302: { description: 'Redirect back to app or onboarding terms' },
    400: ERROR_RESPONSE,
    500: ERROR_RESPONSE,
  },
});

const logoutRoute = createRoute({
  method: 'post',
  path: '/api/v1/auth/logout',
  responses: {
    204: { description: 'Session terminated' },
    401: ERROR_RESPONSE,
    403: ERROR_RESPONSE,
  },
});

function formatAuthCookie(name: string, value: string, maxAgeSeconds: number, environment: string): string {
  const secure = environment === 'local' ? '' : '; Secure';
  return `${name}=${value}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`;
}

function assertSameOriginRequest(
  secFetchSite: string | undefined,
  originHeader: string | undefined,
  appPublicOrigin: string,
): void {
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    throw new AppError(
      ERROR_CODE.ERR_BAD_REQUEST,
      403,
      'Cross-origin state-changing requests are not allowed.',
    );
  }
  if (originHeader && originHeader !== new URL(appPublicOrigin).origin) {
    throw new AppError(
      ERROR_CODE.ERR_BAD_REQUEST,
      403,
      'Cross-origin state-changing requests are not allowed.',
    );
  }
}

async function readOptionalStartBody(request: Request): Promise<z.infer<typeof StartOAuthLoginBodySchema>> {
  const raw = await request.text();
  if (raw.trim().length === 0) {
    return {};
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new AppError(ERROR_CODE.ERR_BAD_REQUEST, 400, 'Malformed request payload.');
  }
  const parsed = StartOAuthLoginBodySchema.safeParse(json);
  if (!parsed.success) {
    throw new AppError(ERROR_CODE.ERR_BAD_REQUEST, 400, 'Malformed request payload.');
  }
  return parsed.data;
}

function registerStartRoute(app: OpenAPIHono<ApiBindings>): void {
  app.openapi(startOAuthRoute, async (c) => {
    assertSameOriginRequest(c.req.header('sec-fetch-site'), c.req.header('origin'), c.env.APP_PUBLIC_ORIGIN);
    const { provider } = c.req.valid('param');
    const body = c.req.raw.bodyUsed ? (c.req.valid('json') ?? {}) : await readOptionalStartBody(c.req.raw);
    const result = await startOAuthLogin(
      {
        provider,
        redirectAfterLogin: body.redirectAfterLogin,
        sessionSecret: resolveSessionSecret(c.env),
      },
      { gateway: createArcticOAuthGateway(c.env) },
    );
    c.header(
      'Set-Cookie',
      formatAuthCookie(
        OAUTH_STATE_COOKIE_NAME,
        result.stateCookieValue,
        TEN_MINUTES_SECONDS,
        c.env.ENVIRONMENT,
      ),
      { append: true },
    );
    return c.json({ authorizeUrl: result.authorizeUrl }, 200);
  });
}

function registerCallbackRoute(app: OpenAPIHono<ApiBindings>): void {
  app.openapi(oauthCallbackRoute, async (c) => {
    const { provider } = c.req.valid('param');
    const query = c.req.valid('query');
    const rawStateCookie = parseCookieValue(c.req.header('cookie'), OAUTH_STATE_COOKIE_NAME);
    const result = await handleOAuthCallback(
      {
        provider,
        code: query.code,
        state: query.state,
        error: query.error,
        rawStateCookie,
        sessionSecret: resolveSessionSecret(c.env),
      },
      {
        gateway: createArcticOAuthGateway(c.env),
        sessionRepository: createDrizzleSessionRepository(c.env.DB),
      },
    );

    c.header('Set-Cookie', formatAuthCookie(OAUTH_STATE_COOKIE_NAME, '', 0, c.env.ENVIRONMENT), {
      append: true,
    });
    if (
      result.kind !== 'pending_terms' &&
      parseCookieValue(c.req.header('cookie'), PENDING_OAUTH_COOKIE_NAME) !== null
    ) {
      c.header('Set-Cookie', formatAuthCookie(PENDING_OAUTH_COOKIE_NAME, '', 0, c.env.ENVIRONMENT), {
        append: true,
      });
    }
    if (result.kind === 'authenticated') {
      c.header(
        'Set-Cookie',
        formatAuthCookie(SESSION_COOKIE_NAME, result.rawSessionToken, THIRTY_DAYS_SECONDS, c.env.ENVIRONMENT),
        { append: true },
      );
    } else if (result.kind === 'pending_terms') {
      c.header(
        'Set-Cookie',
        formatAuthCookie(
          PENDING_OAUTH_COOKIE_NAME,
          result.pendingCookieValue,
          FIFTEEN_MINUTES_SECONDS,
          c.env.ENVIRONMENT,
        ),
        { append: true },
      );
    }

    const baseOrigin = c.env.APP_PUBLIC_ORIGIN.replace(/\/+$/u, '');
    return c.redirect(`${baseOrigin}${result.redirectPath}`, 302);
  });
}

function registerLogoutRoute(app: OpenAPIHono<ApiBindings>): void {
  app.openapi(logoutRoute, async (c) => {
    assertSameOriginRequest(c.req.header('sec-fetch-site'), c.req.header('origin'), c.env.APP_PUBLIC_ORIGIN);
    const rawSessionToken = parseCookieValue(c.req.header('cookie'), SESSION_COOKIE_NAME);
    await logoutSession({ rawSessionToken }, { sessionRepository: createDrizzleSessionRepository(c.env.DB) });
    c.header('Set-Cookie', formatAuthCookie(SESSION_COOKIE_NAME, '', 0, c.env.ENVIRONMENT), { append: true });
    return c.body(null, 204);
  });
}

// Đăng ký các route OAuth PKCE (/start, /callback) và hủy phiên (/logout) (TS §4 & §5.1).
export function registerAuthRoutes(app: OpenAPIHono<ApiBindings>): void {
  registerStartRoute(app);
  registerCallbackRoute(app);
  registerLogoutRoute(app);
}
