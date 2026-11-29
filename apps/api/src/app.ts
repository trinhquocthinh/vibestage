import { OpenAPIHono } from '@hono/zod-openapi';
import { ERROR_CODE } from '@vibestage/contracts';
import { registerHealthRoutes, type ApiBindings } from './features/health/presentation/healthRoutes.js';
import { apiErrorHandler } from './shared/middleware/errorHandler.js';

export function createApiApp(): OpenAPIHono<ApiBindings> {
  const app = new OpenAPIHono<ApiBindings>();

  app.onError(apiErrorHandler);

  app.use('*', async (c, next) => {
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (c.env?.ENVIRONMENT === 'sit') {
      c.header('X-Robots-Tag', 'noindex, nofollow');
    }
  });

  registerHealthRoutes(app);

  app.notFound((c) =>
    c.json(
      {
        error: {
          code: ERROR_CODE.ERR_NOT_FOUND,
          message: 'The requested endpoint does not exist.',
        },
      },
      404,
    ),
  );

  return app;
}
