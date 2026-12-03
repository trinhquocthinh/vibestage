import { OpenAPIHono } from '@hono/zod-openapi';
import { ERROR_CODE } from '@vibestage/contracts';
import { registerAnalyticsRoutes } from './features/analytics/presentation/analyticsRoutes.js';
import { createCfAccessJwtVerifier } from './features/auth/infrastructure/cfAccessJwtVerifier.js';
import { registerAccountRoutes } from './features/auth/presentation/accountRoutes.js';
import { registerAuthRoutes } from './features/auth/presentation/authRoutes.js';
import { registerHealthRoutes, type ApiBindings } from './features/health/presentation/healthRoutes.js';
import { registerAdminOpsRoutes } from './features/moderation/presentation/adminOpsRoutes.js';
import { registerModerationRoutes } from './features/moderation/presentation/moderationRoutes.js';
import { registerMediaRoutes } from './features/scenes/presentation/mediaRoutes.js';
import { registerSceneRoutes } from './features/scenes/presentation/sceneRoutes.js';
import { registerSocialExportRoutes } from './features/social-exports/presentation/socialExportRoutes.js';
import { registerStageProfileRoutes } from './features/stage-profiles/presentation/stageProfileRoutes.js';
import { registerDevSeedSessionRoute } from './shared/auth/registerDevSeedSessionRoute.js';
import { createAdminAuthMiddleware } from './shared/middleware/adminAuth.js';
import { createCsrfOriginGuard } from './shared/middleware/csrfOriginGuard.js';
import { apiErrorHandler } from './shared/middleware/errorHandler.js';
import { registerRequestBodyLimits } from './shared/middleware/requestBodyLimit.js';

export function createApiApp(): OpenAPIHono<ApiBindings> {
  const app = new OpenAPIHono<ApiBindings>({
    defaultHook: (result, c) => {
      if (!result.success) {
        return c.json(
          {
            error: {
              code: ERROR_CODE.ERR_BAD_REQUEST,
              message: 'Malformed request payload.',
            },
          },
          400,
        );
      }
      return undefined;
    },
  });

  app.onError(apiErrorHandler);

  app.use('*', async (c, next) => {
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (c.env?.ENVIRONMENT === 'sit') {
      c.header('X-Robots-Tag', 'noindex, nofollow');
    }
  });

  app.use('/api/*', createCsrfOriginGuard());
  registerRequestBodyLimits(app);
  app.use('/api/v1/admin/*', createAdminAuthMiddleware(createCfAccessJwtVerifier()));

  registerHealthRoutes(app);
  registerAuthRoutes(app);
  registerAccountRoutes(app);
  registerAnalyticsRoutes(app);
  registerModerationRoutes(app);
  registerAdminOpsRoutes(app);
  registerSceneRoutes(app);
  registerMediaRoutes(app);
  registerSocialExportRoutes(app);
  registerStageProfileRoutes(app);
  registerDevSeedSessionRoute(app);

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
