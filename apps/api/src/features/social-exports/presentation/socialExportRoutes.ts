import { createRoute, type OpenAPIHono } from '@hono/zod-openapi';
import {
  AuthorizeSocialExportBodySchema,
  AuthorizeSocialExportResponseSchema,
  CommitSocialExportBodySchema,
  CommitSocialExportResponseSchema,
  ErrorEnvelopeSchema,
} from '@vibestage/contracts';
import type { ApiBindings } from '@api/features/health/presentation/healthRoutes.js';
import { createDrizzleScenePresetRepository } from '@api/features/scenes/infrastructure/drizzleScenePresetRepository.js';
import { resolveOptionalActor } from '@api/shared/auth/resolveOptionalActor.js';
import { resolveQuotaSecret } from '@api/shared/env/resolveQuotaSecret.js';
import { authorizeSocialExport } from '../application/authorizeSocialExport.js';
import { commitSocialExport } from '../application/commitSocialExport.js';
import { createDrizzleSocialExportQuotaRepository } from '../infrastructure/drizzleSocialExportQuotaRepository.js';

const ERROR_RESPONSE = {
  description: 'Standard API error envelope',
  content: { 'application/json': { schema: ErrorEnvelopeSchema } },
};

const authorizeSocialExportRoute = createRoute({
  method: 'post',
  path: '/api/v1/social-exports/authorize',
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: AuthorizeSocialExportBodySchema } },
    },
  },
  responses: {
    200: {
      description: 'Authorized social export token and effective policy',
      content: { 'application/json': { schema: AuthorizeSocialExportResponseSchema } },
    },
    400: ERROR_RESPONSE,
    403: ERROR_RESPONSE,
    404: ERROR_RESPONSE,
    422: ERROR_RESPONSE,
    429: ERROR_RESPONSE,
    500: ERROR_RESPONSE,
  },
});

const commitSocialExportRoute = createRoute({
  method: 'post',
  path: '/api/v1/social-exports/commit',
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: CommitSocialExportBodySchema } },
    },
  },
  responses: {
    200: {
      description: 'Atomically committed social export quota',
      content: { 'application/json': { schema: CommitSocialExportResponseSchema } },
    },
    400: ERROR_RESPONSE,
    401: ERROR_RESPONSE,
    403: ERROR_RESPONSE,
    429: ERROR_RESPONSE,
    500: ERROR_RESPONSE,
  },
});

async function resolveRequestContext(c: {
  req: { header: (name: string) => string | undefined };
  env: ApiBindings['Bindings'];
}) {
  const cookieHeader = c.req.header('cookie');
  const actor = await resolveOptionalActor(c.env.DB, cookieHeader);
  const quotaSecret = resolveQuotaSecret(c.env);
  return { cookieHeader, actor, quotaSecret };
}

// Đăng ký cặp endpoint OpenAPI cấp quyền và chốt hạn mức SocialExport (SPEC-005, BR-025, BR-026).
export function registerSocialExportRoutes(app: OpenAPIHono<ApiBindings>): void {
  app.openapi(authorizeSocialExportRoute, async (c) => {
    const ctx = await resolveRequestContext(c);
    const result = await authorizeSocialExport(
      {
        ...ctx,
        cfConnectingIp: c.req.header('cf-connecting-ip'),
        environment: c.env.ENVIRONMENT,
        body: c.req.valid('json'),
        onSetGuestCookie: (header) => {
          c.header('Set-Cookie', header, { append: true });
        },
      },
      {
        presetRepository: createDrizzleScenePresetRepository(c.env.DB),
        quotaRepository: createDrizzleSocialExportQuotaRepository(c.env.DB),
      },
    );
    return c.json(result, 200);
  });

  app.openapi(commitSocialExportRoute, async (c) => {
    const ctx = await resolveRequestContext(c);
    const result = await commitSocialExport(
      { ...ctx, body: c.req.valid('json') },
      { quotaRepository: createDrizzleSocialExportQuotaRepository(c.env.DB) },
    );
    return c.json(result, 200);
  });
}
