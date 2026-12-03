import { createRoute, z, type OpenAPIHono } from '@hono/zod-openapi';
import {
  ErrorEnvelopeSchema,
  MyStageProfileResponseSchema,
  PublicStageViewDtoSchema,
  StageProfileDtoSchema,
  UpsertStageProfileRequestSchema,
} from '@vibestage/contracts';
import { createDrizzleQuotaRepository } from '@api/features/billing/infrastructure/drizzleQuotaRepository.js';
import type { ApiBindings } from '@api/features/health/presentation/healthRoutes.js';
import { createR2MediaStorage } from '@api/features/scenes/infrastructure/r2MediaStorage.js';
import { getAuthenticatedActor, requireSessionAuth } from '@api/shared/middleware/sessionAuth.js';
import { getMyStageProfile } from '../application/getMyStageProfile.js';
import { getPublicStageProfile } from '../application/getPublicStageProfile.js';
import { upsertStageProfile } from '../application/upsertStageProfile.js';
import { createDrizzlePublicStageProfileRepository } from '../infrastructure/drizzlePublicStageProfileRepository.js';
import { createDrizzleStageProfileRepository } from '../infrastructure/drizzleStageProfileRepository.js';
import {
  parseJsonStageProfilePayload,
  parseMultipartStageProfilePayload,
  UpsertStageProfileMultipartSchema,
} from './parseStageProfilePayload.js';
import { isPrefetchOrBotRequest } from './renderStageHtmlWithOg.js';

const ERROR_RESPONSE = {
  description: 'Standard API error envelope',
  content: { 'application/json': { schema: ErrorEnvelopeSchema } },
};

const PublicStageHandleParamSchema = z.object({
  handle: z.string().min(1),
});

const getMyStageProfileRoute = createRoute({
  method: 'get',
  path: '/api/v1/stage-profiles/me',
  middleware: [requireSessionAuth] as const,
  responses: {
    200: {
      description: 'Authenticated owner stage profile, view counter, and owned scenes summary',
      content: { 'application/json': { schema: MyStageProfileResponseSchema } },
    },
    401: ERROR_RESPONSE,
    403: ERROR_RESPONSE,
    500: ERROR_RESPONSE,
  },
});

const getPublicStageProfileRoute = createRoute({
  method: 'get',
  path: '/api/v1/stage-profiles/public/{handle}',
  request: { params: PublicStageHandleParamSchema },
  responses: {
    200: {
      description: 'Public stage profile view without PII and filtered to published blocks/scenes',
      content: { 'application/json': { schema: PublicStageViewDtoSchema } },
    },
    404: ERROR_RESPONSE,
    422: ERROR_RESPONSE,
    500: ERROR_RESPONSE,
  },
});

const upsertMyStageProfileRoute = createRoute({
  method: 'put',
  path: '/api/v1/stage-profiles/me',
  middleware: [requireSessionAuth] as const,
  request: {
    // @hono/zod-openapi chạy validator cho từng content-type khi đặt required: true trên body đa định dạng (giống sceneRoutes.ts).
    body: {
      content: {
        'application/json': { schema: UpsertStageProfileRequestSchema },
        'multipart/form-data': { schema: UpsertStageProfileMultipartSchema },
      },
    },
  },
  responses: {
    200: {
      description: 'Saved or published stage profile',
      content: { 'application/json': { schema: StageProfileDtoSchema } },
    },
    400: ERROR_RESPONSE,
    401: ERROR_RESPONSE,
    403: ERROR_RESPONSE,
    404: ERROR_RESPONSE,
    409: ERROR_RESPONSE,
    413: ERROR_RESPONSE,
    415: ERROR_RESPONSE,
    422: ERROR_RESPONSE,
    500: ERROR_RESPONSE,
  },
});

// Đăng ký bộ route OpenAPI quản lý hồ sơ lưới cá nhân (/me) và trang công khai (/public/{handle}) (SPEC-007, SPEC-008, SPEC-015).
export function registerStageProfileRoutes(app: OpenAPIHono<ApiBindings>): void {
  app.openapi(getMyStageProfileRoute, async (c) => {
    const actor = getAuthenticatedActor(c);
    const response = await getMyStageProfile(
      { actor },
      { stageProfileRepository: createDrizzleStageProfileRepository(c.env.DB) },
    );
    return c.json(response, 200);
  });

  app.openapi(getPublicStageProfileRoute, async (c) => {
    const { handle } = c.req.valid('param');
    const countView = !isPrefetchOrBotRequest(c.req.raw);
    const publicView = await getPublicStageProfile(
      handle,
      createDrizzlePublicStageProfileRepository(c.env.DB),
      { countView },
    );
    c.header('Cache-Control', 'no-store');
    return c.json(publicView, 200);
  });

  app.openapi(upsertMyStageProfileRoute, async (c) => {
    const actor = getAuthenticatedActor(c);
    const contentType = c.req.header('content-type') ?? '';
    const parsed = contentType.includes('multipart/form-data')
      ? await parseMultipartStageProfilePayload(c.req.valid('form'))
      : parseJsonStageProfilePayload(c.req.valid('json'));

    const saved = await upsertStageProfile(
      {
        actor,
        handle: parsed.request.handle,
        displayName: parsed.request.displayName,
        bio: parsed.request.bio,
        hideFooterBadge: parsed.request.hideFooterBadge,
        targetStatus: parsed.request.targetStatus,
        blocks: parsed.request.blocks,
        ogPosterBytes: parsed.ogPosterBytes,
      },
      {
        stageProfileRepository: createDrizzleStageProfileRepository(c.env.DB),
        quotaRepository: createDrizzleQuotaRepository(c.env.DB),
        mediaStorage: createR2MediaStorage(c.env.MEDIA_BUCKET),
      },
    );
    return c.json(saved, 200);
  });
}
