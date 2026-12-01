import type { OpenAPIHono } from '@hono/zod-openapi';
import { bodyLimit } from 'hono/body-limit';
import type { MiddlewareHandler } from 'hono';
import { ERROR_CODE } from '@vibestage/contracts';
import type { ApiBindings } from '@api/features/health/presentation/healthRoutes.js';

const JSON_BODY_LIMIT_BYTES = 256 * 1024;
const MEDIA_UPLOAD_LIMIT_BYTES = 10 * 1024 * 1024;

function isMediaBodyPath(path: string, method: string): boolean {
  const upperMethod = method.toUpperCase();
  return (
    (upperMethod === 'PATCH' && path.startsWith('/api/v1/scenes/')) ||
    path === '/api/v1/media-assets' ||
    path.startsWith('/api/v1/media-assets/') ||
    (upperMethod === 'PUT' && path === '/api/v1/stage-profiles/me')
  );
}

function createEnvelopeLimit(
  maxSize: number,
  code: typeof ERROR_CODE.ERR_BAD_REQUEST | typeof ERROR_CODE.ERR_MEDIA_TOO_LARGE,
  message: string,
): MiddlewareHandler<ApiBindings> {
  return bodyLimit({
    maxSize,
    onError: (c) => c.json({ error: { code, message } }, 413),
  });
}

// Áp giới hạn kích thước thân request toàn cục trên /api/* ([LOW-E2-01]): 10 MB cho route upload/poster, 256 KB cho JSON.
export function registerRequestBodyLimits(app: OpenAPIHono<ApiBindings>): void {
  const mediaLimit = createEnvelopeLimit(
    MEDIA_UPLOAD_LIMIT_BYTES,
    ERROR_CODE.ERR_MEDIA_TOO_LARGE,
    'Uploaded image exceeds the maximum allowed size.',
  );
  const jsonLimit = createEnvelopeLimit(
    JSON_BODY_LIMIT_BYTES,
    ERROR_CODE.ERR_BAD_REQUEST,
    'Request body exceeds maximum allowed size.',
  );

  app.use('/api/*', async (c, next) => {
    const handler = isMediaBodyPath(c.req.path, c.req.method) ? mediaLimit : jsonLimit;
    return handler(c, next);
  });
}
