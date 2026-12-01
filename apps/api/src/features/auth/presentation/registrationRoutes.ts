import { createRoute, type OpenAPIHono } from '@hono/zod-openapi';
import {
  AuthSessionResponseSchema,
  CompleteRegistrationBodySchema,
  CompleteRegistrationResponseSchema,
  ERROR_CODE,
} from '@vibestage/contracts';
import type { ApiBindings } from '@api/features/health/presentation/healthRoutes.js';
import { createDrizzleScenePresetRepository } from '@api/features/scenes/infrastructure/drizzleScenePresetRepository.js';
import { createDrizzleSceneRepository } from '@api/features/scenes/infrastructure/drizzleSceneRepository.js';
import { parseCookieValue, SESSION_COOKIE_NAME } from '@api/shared/auth/hashSessionToken.js';
import { resolveSessionSecret } from '@api/shared/env/resolveSessionSecret.js';
import { AppError } from '@api/shared/errors/AppError.js';
import { completeRegistration } from '../application/completeRegistration.js';
import { readAuthSession } from '../application/readAuthSession.js';
import { createDrizzleRegistrationRepository } from '../infrastructure/drizzleRegistrationRepository.js';
import { createDrizzleSessionRepository } from '../infrastructure/drizzleSessionRepository.js';
import {
  assertSameOriginRequest,
  AUTH_ERROR_RESPONSE,
  formatAuthCookie,
  PENDING_OAUTH_COOKIE_NAME,
  THIRTY_DAYS_SECONDS,
} from './authCookieUtils.js';

const getSessionRoute = createRoute({
  method: 'get',
  path: '/api/v1/auth/session',
  responses: {
    200: {
      description: 'Current session or pending onboarding state',
      content: { 'application/json': { schema: AuthSessionResponseSchema } },
    },
    403: AUTH_ERROR_RESPONSE,
    500: AUTH_ERROR_RESPONSE,
  },
});

const completeRegistrationRoute = createRoute({
  method: 'post',
  path: '/api/v1/auth/complete-registration',
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: CompleteRegistrationBodySchema } },
    },
  },
  responses: {
    200: {
      description: 'Completed registration and promoted free draft if present',
      content: { 'application/json': { schema: CompleteRegistrationResponseSchema } },
    },
    400: AUTH_ERROR_RESPONSE,
    401: AUTH_ERROR_RESPONSE,
    403: AUTH_ERROR_RESPONSE,
    404: AUTH_ERROR_RESPONSE,
    409: AUTH_ERROR_RESPONSE,
    422: AUTH_ERROR_RESPONSE,
    500: AUTH_ERROR_RESPONSE,
  },
});

function registerGetSessionRoute(app: OpenAPIHono<ApiBindings>): void {
  app.openapi(getSessionRoute, async (c) => {
    const cookieHeader = c.req.header('cookie');
    const result = await readAuthSession(
      {
        rawSessionToken: parseCookieValue(cookieHeader, SESSION_COOKIE_NAME),
        rawPendingCookie: parseCookieValue(cookieHeader, PENDING_OAUTH_COOKIE_NAME),
        sessionSecret: resolveSessionSecret(c.env),
      },
      {
        sessionRepository: createDrizzleSessionRepository(c.env.DB),
        registrationRepository: createDrizzleRegistrationRepository(c.env.DB),
      },
    );
    return c.json(result, 200);
  });
}

function registerCompleteRegistrationRoute(app: OpenAPIHono<ApiBindings>): void {
  app.openapi(completeRegistrationRoute, async (c) => {
    assertSameOriginRequest(c.req.header('sec-fetch-site'), c.req.header('origin'), c.env.APP_PUBLIC_ORIGIN);
    const cookieHeader = c.req.header('cookie');
    const rawPendingCookie = parseCookieValue(cookieHeader, PENDING_OAUTH_COOKIE_NAME);
    const body = c.req.valid('json');

    try {
      const result = await completeRegistration(
        {
          rawPendingCookie,
          measurementCookieHeader: cookieHeader,
          body,
          sessionSecret: resolveSessionSecret(c.env),
        },
        {
          sessionRepository: createDrizzleSessionRepository(c.env.DB),
          registrationRepository: createDrizzleRegistrationRepository(c.env.DB),
          presetRepository: createDrizzleScenePresetRepository(c.env.DB),
          sceneRepository: createDrizzleSceneRepository(c.env.DB),
        },
      );
      c.header('Set-Cookie', formatAuthCookie(PENDING_OAUTH_COOKIE_NAME, '', 0, c.env.ENVIRONMENT), {
        append: true,
      });
      c.header(
        'Set-Cookie',
        formatAuthCookie(SESSION_COOKIE_NAME, result.rawSessionToken, THIRTY_DAYS_SECONDS, c.env.ENVIRONMENT),
        { append: true },
      );
      return c.json(result.response, 200);
    } catch (error) {
      if (error instanceof AppError && error.code === ERROR_CODE.ERR_ACCOUNT_SUSPENDED) {
        c.header('Set-Cookie', formatAuthCookie(PENDING_OAUTH_COOKIE_NAME, '', 0, c.env.ENVIRONMENT), {
          append: true,
        });
      }
      throw error;
    }
  });
}

// Đăng ký các endpoint đọc phiên (/session) và hoàn tất điều khoản (/complete-registration) (SPEC-003).
export function registerRegistrationRoutes(app: OpenAPIHono<ApiBindings>): void {
  registerGetSessionRoute(app);
  registerCompleteRegistrationRoute(app);
}
