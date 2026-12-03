import { createRoute, type OpenAPIHono } from '@hono/zod-openapi';
import {
  AccountDataExportSchema,
  DeleteAccountBodySchema,
  DeleteAccountResponseSchema,
} from '@vibestage/contracts';
import type { ApiBindings } from '@api/features/health/presentation/healthRoutes.js';
import { SESSION_COOKIE_NAME } from '@api/shared/auth/hashSessionToken.js';
import { resolveAuthenticatedActor } from '@api/shared/auth/resolveAuthenticatedActor.js';
import { deleteAccountPermanently } from '../application/deleteAccountPermanently.js';
import { exportAccountData } from '../application/exportAccountData.js';
import { createDrizzleAccountLifecycleRepository } from '../infrastructure/drizzleAccountLifecycleRepository.js';
import { createR2AccountMediaCleanup } from '../infrastructure/r2AccountMediaCleanup.js';
import { AUTH_ERROR_RESPONSE, formatAuthCookie } from './authCookieUtils.js';

const exportAccountRoute = createRoute({
  method: 'get',
  path: '/api/v1/accounts/me/export',
  responses: {
    200: {
      description: 'Personal account data export JSON attachment',
      content: { 'application/json': { schema: AccountDataExportSchema } },
    },
    401: AUTH_ERROR_RESPONSE,
    403: AUTH_ERROR_RESPONSE,
  },
});

const deleteAccountRoute = createRoute({
  method: 'delete',
  path: '/api/v1/accounts/me',
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: DeleteAccountBodySchema } },
    },
  },
  responses: {
    200: {
      description: 'Account permanently deleted across D1 and R2',
      content: { 'application/json': { schema: DeleteAccountResponseSchema } },
    },
    400: AUTH_ERROR_RESPONSE,
    401: AUTH_ERROR_RESPONSE,
    403: AUTH_ERROR_RESPONSE,
    422: AUTH_ERROR_RESPONSE,
  },
});

// Đăng ký 2 endpoint vòng đời tài khoản: xuất dữ liệu JSON & xóa cứng tài khoản (SPEC-014, TS §4, TC-039, TC-040).
export function registerAccountRoutes(app: OpenAPIHono<ApiBindings>): void {
  app.openapi(exportAccountRoute, async (c) => {
    const actor = await resolveAuthenticatedActor(c.env.DB, c.req.header('cookie'));
    const data = await exportAccountData(
      { userId: actor.userId },
      { accountLifecycleRepository: createDrizzleAccountLifecycleRepository(c.env.DB) },
    );
    c.header('Cache-Control', 'no-store');
    c.header('Content-Disposition', 'attachment; filename="vibestage-account-export.json"');
    return c.json(data, 200);
  });

  app.openapi(deleteAccountRoute, async (c) => {
    const actor = await resolveAuthenticatedActor(c.env.DB, c.req.header('cookie'));
    const body = c.req.valid('json');
    const result = await deleteAccountPermanently(
      { userId: actor.userId, confirmationText: body.confirmationText },
      {
        accountLifecycleRepository: createDrizzleAccountLifecycleRepository(c.env.DB),
        mediaCleanup: createR2AccountMediaCleanup(c.env.MEDIA_BUCKET),
      },
    );
    c.header('Cache-Control', 'no-store');
    c.header('Set-Cookie', formatAuthCookie(SESSION_COOKIE_NAME, '', 0, c.env.ENVIRONMENT), { append: true });
    return c.json(result, 200);
  });
}
