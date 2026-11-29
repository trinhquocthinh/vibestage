import type { OpenAPIHono } from '@hono/zod-openapi';
import { ERROR_CODE } from '@vibestage/contracts';
import type { ApiBindings } from '@api/features/health/presentation/healthRoutes.js';
import { AppError } from '@api/shared/errors/AppError.js';
import { readPublicMediaObject } from '../application/readPublicMediaObject.js';
import { createR2MediaStorage } from '../infrastructure/r2MediaStorage.js';

const MEDIA_PREFIX = '/media/';
const IMMUTABLE_CACHE_HEADER = 'public, max-age=31536000, immutable';
const MEDIA_CSP_HEADER = "default-src 'none'";

function extractMediaKey(requestUrl: string): string {
  const pathname = new URL(requestUrl).pathname;
  if (!pathname.startsWith(MEDIA_PREFIX)) {
    throw new AppError(ERROR_CODE.ERR_NOT_FOUND, 404, 'The requested media asset does not exist.');
  }
  const encodedKey = pathname.slice(MEDIA_PREFIX.length);
  try {
    return decodeURIComponent(encodedKey);
  } catch {
    throw new AppError(ERROR_CODE.ERR_NOT_FOUND, 404, 'The requested media asset does not exist.');
  }
}

// Route công khai /media/* phục vụ ScenePoster & ảnh tĩnh từ R2 qua Edge Cache (05-tech-spec §4, BR-058).
export function registerMediaRoutes(app: OpenAPIHono<ApiBindings>): void {
  app.get('/media/*', async (c) => {
    const key = extractMediaKey(c.req.url);
    const mediaStorage = createR2MediaStorage(c.env.MEDIA_BUCKET);
    const stored = await readPublicMediaObject(key, mediaStorage);

    const headers = new Headers({
      'Content-Type': stored.contentType,
      'Cache-Control': IMMUTABLE_CACHE_HEADER,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': MEDIA_CSP_HEADER,
      ETag: stored.etag,
    });

    const ifNoneMatch = c.req.header('if-none-match');
    if (ifNoneMatch && (ifNoneMatch === stored.etag || ifNoneMatch === `W/${stored.etag}`)) {
      return new Response(null, { status: 304, headers });
    }

    return new Response(stored.body, { status: 200, headers });
  });
}
