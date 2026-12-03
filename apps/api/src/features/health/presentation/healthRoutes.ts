import { createRoute, type OpenAPIHono } from '@hono/zod-openapi';
import { ErrorEnvelopeSchema, HealthResponseSchema } from '@vibestage/contracts';
import type { AuthenticatedActor } from '@api/shared/auth/resolveAuthenticatedActor.js';
import type { AdminIdentity } from '@api/shared/middleware/adminAuth.js';
import { checkHealth } from '../application/checkHealth.js';
import { createD1HealthProbe } from '../infrastructure/d1HealthProbe.js';

export type ApiBindings = {
  Bindings: Env;
  Variables: {
    actor?: AuthenticatedActor;
    admin?: AdminIdentity;
  };
};

const healthRoute = createRoute({
  method: 'get',
  path: '/api/v1/health',
  responses: {
    200: {
      description: 'Worker and D1 health status',
      content: {
        'application/json': {
          schema: HealthResponseSchema,
        },
      },
    },
    500: {
      description: 'Internal failure',
      content: {
        'application/json': {
          schema: ErrorEnvelopeSchema,
        },
      },
    },
  },
});

export function registerHealthRoutes(app: OpenAPIHono<ApiBindings>): void {
  app.openapi(healthRoute, async (c) => {
    const probe = createD1HealthProbe(c.env.DB);
    const payload = await checkHealth(c.env.ENVIRONMENT, probe);
    return c.json(payload, 200);
  });
}
