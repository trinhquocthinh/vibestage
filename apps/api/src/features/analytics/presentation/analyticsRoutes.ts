import { createRoute, type OpenAPIHono } from '@hono/zod-openapi';
import {
  ErrorEnvelopeSchema,
  TrackProductEventsBodySchema,
  TrackProductEventsResponseSchema,
} from '@vibestage/contracts';
import type { ApiBindings } from '@api/features/health/presentation/healthRoutes.js';
import { resolveOptionalQuotaRequestContext } from '@api/shared/auth/resolveOptionalQuotaRequestContext.js';
import { trackProductEvents } from '../application/trackProductEvents.js';
import { createDrizzleProductEventRepository } from '../infrastructure/drizzleProductEventRepository.js';

const ERROR_RESPONSE = {
  description: 'Standard API error envelope',
  content: { 'application/json': { schema: ErrorEnvelopeSchema } },
};

const trackProductEventsRoute = createRoute({
  method: 'post',
  path: '/api/v1/events',
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: TrackProductEventsBodySchema } },
    },
  },
  responses: {
    202: {
      description: 'Accepted anonymized product funnel events batch',
      content: { 'application/json': { schema: TrackProductEventsResponseSchema } },
    },
    400: ERROR_RESPONSE,
    403: ERROR_RESPONSE,
    422: ERROR_RESPONSE,
    429: ERROR_RESPONSE,
    500: ERROR_RESPONSE,
  },
});

// Đăng ký endpoint OpenAPI POST /api/v1/events ghi nhận lô sự kiện phễu ẩn danh (SPEC-017, BR-050).
export function registerAnalyticsRoutes(app: OpenAPIHono<ApiBindings>): void {
  app.openapi(trackProductEventsRoute, async (c) => {
    const ctx = await resolveOptionalQuotaRequestContext(c);
    const result = await trackProductEvents(
      {
        ...ctx,
        cfConnectingIp: c.req.header('cf-connecting-ip'),
        environment: c.env.ENVIRONMENT,
        body: c.req.valid('json'),
        onSetMeasurementCookie: (header) => {
          c.header('Set-Cookie', header, { append: true });
        },
      },
      { eventRepository: createDrizzleProductEventRepository(c.env.DB) },
    );
    return c.json(result, 202);
  });
}
