import { createRoute, z, type OpenAPIHono } from '@hono/zod-openapi';
import {
  CreateSceneBodySchema,
  ErrorEnvelopeSchema,
  ListScenePresetsQuerySchema,
  ListScenePresetsResponseSchema,
  RemixPublicSceneResponseSchema,
  SceneDtoSchema,
  UpdateSceneJsonBodySchema,
} from '@vibestage/contracts';
import { createDrizzleQuotaRepository } from '@api/features/billing/infrastructure/drizzleQuotaRepository.js';
import type { ApiBindings } from '@api/features/health/presentation/healthRoutes.js';
import { getAuthenticatedActor, requireSessionAuth } from '@api/shared/middleware/sessionAuth.js';
import { createRemixScene } from '../application/createRemixScene.js';
import { getMyScene } from '../application/getMyScene.js';
import { listActiveScenePresets } from '../application/listActiveScenePresets.js';
import { saveAndPublishScene } from '../application/saveAndPublishScene.js';
import { createDrizzleScenePresetRepository } from '../infrastructure/drizzleScenePresetRepository.js';
import { createDrizzleSceneRemixRepository } from '../infrastructure/drizzleSceneRemixRepository.js';
import { createDrizzleSceneRepository } from '../infrastructure/drizzleSceneRepository.js';
import { createR2MediaStorage } from '../infrastructure/r2MediaStorage.js';
import {
  parseJsonPatchPayload,
  parseMultipartPatchPayload,
  UpdateSceneMultipartSchema,
} from './parseScenePatchPayload.js';

const SceneIdParamSchema = z.object({
  sceneId: z.string().min(1),
});

const ERROR_RESPONSE = {
  description: 'Standard API error envelope',
  content: { 'application/json': { schema: ErrorEnvelopeSchema } },
};

const listPresetsRoute = createRoute({
  method: 'get',
  path: '/api/v1/scene-presets',
  request: { query: ListScenePresetsQuerySchema },
  responses: {
    200: {
      description: 'Active, license-verified scene presets',
      content: { 'application/json': { schema: ListScenePresetsResponseSchema } },
    },
    400: ERROR_RESPONSE,
    500: ERROR_RESPONSE,
  },
});

const createSceneRoute = createRoute({
  method: 'post',
  path: '/api/v1/scenes',
  middleware: [requireSessionAuth] as const,
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: CreateSceneBodySchema } },
    },
  },
  responses: {
    201: {
      description: 'Created draft scene',
      content: { 'application/json': { schema: SceneDtoSchema } },
    },
    400: ERROR_RESPONSE,
    401: ERROR_RESPONSE,
    403: ERROR_RESPONSE,
    404: ERROR_RESPONSE,
    409: ERROR_RESPONSE,
    422: ERROR_RESPONSE,
  },
});

const getSceneRoute = createRoute({
  method: 'get',
  path: '/api/v1/scenes/{sceneId}',
  middleware: [requireSessionAuth] as const,
  request: { params: SceneIdParamSchema },
  responses: {
    200: {
      description: 'Owned scene details',
      content: { 'application/json': { schema: SceneDtoSchema } },
    },
    401: ERROR_RESPONSE,
    403: ERROR_RESPONSE,
    404: ERROR_RESPONSE,
    422: ERROR_RESPONSE,
    500: ERROR_RESPONSE,
  },
});

const updateSceneRoute = createRoute({
  method: 'patch',
  path: '/api/v1/scenes/{sceneId}',
  middleware: [requireSessionAuth] as const,
  request: {
    params: SceneIdParamSchema,
    body: {
      content: {
        'application/json': { schema: UpdateSceneJsonBodySchema },
        'multipart/form-data': { schema: UpdateSceneMultipartSchema },
      },
    },
  },
  responses: {
    200: {
      description: 'Updated or published scene',
      content: { 'application/json': { schema: SceneDtoSchema } },
    },
    400: ERROR_RESPONSE,
    401: ERROR_RESPONSE,
    403: ERROR_RESPONSE,
    404: ERROR_RESPONSE,
    413: ERROR_RESPONSE,
    415: ERROR_RESPONSE,
    422: ERROR_RESPONSE,
  },
});

const remixSceneRoute = createRoute({
  method: 'post',
  path: '/api/v1/scenes/{sceneId}/remix',
  middleware: [requireSessionAuth] as const,
  request: { params: SceneIdParamSchema },
  responses: {
    200: {
      description: 'Sanitized remix draft requiring Pro plan before saving',
      content: { 'application/json': { schema: RemixPublicSceneResponseSchema } },
    },
    201: {
      description: 'Created and persisted remixed draft scene',
      content: { 'application/json': { schema: RemixPublicSceneResponseSchema } },
    },
    401: ERROR_RESPONSE,
    403: ERROR_RESPONSE,
    404: ERROR_RESPONSE,
    409: ERROR_RESPONSE,
    422: ERROR_RESPONSE,
    500: ERROR_RESPONSE,
  },
});

function createSceneDeps(env: Env) {
  return {
    presetRepository: createDrizzleScenePresetRepository(env.DB),
    sceneRepository: createDrizzleSceneRepository(env.DB),
    mediaStorage: createR2MediaStorage(env.MEDIA_BUCKET),
    quotaRepository: createDrizzleQuotaRepository(env.DB),
  };
}

// Đăng ký bộ route OpenAPI cho kho mẫu cảnh và lưu/công bố Scene (SPEC-001, SPEC-006).
export function registerSceneRoutes(app: OpenAPIHono<ApiBindings>): void {
  app.openapi(listPresetsRoute, async (c) => {
    const query = c.req.valid('query');
    const repository = createDrizzleScenePresetRepository(c.env.DB);
    return c.json(await listActiveScenePresets(query, repository), 200);
  });

  app.openapi(createSceneRoute, async (c) => {
    const actor = getAuthenticatedActor(c);
    const body = c.req.valid('json');
    const scene = await saveAndPublishScene(
      {
        actor,
        presetId: body.presetId,
        title: body.title,
        parameters: body.parameters,
        targetStatus: 'draft',
      },
      createSceneDeps(c.env),
    );
    return c.json(scene, 201);
  });

  app.openapi(getSceneRoute, async (c) => {
    const actor = getAuthenticatedActor(c);
    const { sceneId } = c.req.valid('param');
    const scene = await getMyScene(actor, sceneId, createSceneDeps(c.env));
    return c.json(scene, 200);
  });

  app.openapi(updateSceneRoute, async (c) => {
    const actor = getAuthenticatedActor(c);
    const { sceneId } = c.req.valid('param');
    const deps = createSceneDeps(c.env);
    const contentType = c.req.header('content-type') ?? '';
    const payload = contentType.includes('multipart/form-data')
      ? await parseMultipartPatchPayload(c.req.valid('form'))
      : parseJsonPatchPayload(c.req.valid('json'));

    const scene = await saveAndPublishScene(
      {
        actor,
        sceneId,
        title: payload.title,
        parameters: payload.parameters,
        targetStatus: payload.targetStatus,
        posterBytes: payload.posterBytes,
      },
      deps,
    );
    return c.json(scene, 200);
  });

  app.openapi(remixSceneRoute, async (c) => {
    const actor = getAuthenticatedActor(c);
    const { sceneId } = c.req.valid('param');
    const result = await createRemixScene(actor, sceneId, {
      remixRepository: createDrizzleSceneRemixRepository(c.env.DB),
    });
    return c.json(result.body, result.httpStatus);
  });
}
