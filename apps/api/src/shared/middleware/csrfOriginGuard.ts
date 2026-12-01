import type { MiddlewareHandler } from 'hono';
import { ERROR_CODE } from '@vibestage/contracts';
import type { ApiBindings } from '@api/features/health/presentation/healthRoutes.js';
import { AppError } from '../errors/AppError.js';

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const ALLOWED_FETCH_SITES = new Set(['same-origin', 'none']);

function parseOriginOrNull(value: string): string | null {
  try {
    const parsed = new URL(value);
    return parsed.origin === 'null' ? null : parsed.origin;
  } catch {
    return null;
  }
}

function throwCrossOriginForbidden(): never {
  throw new AppError(
    ERROR_CODE.ERR_BAD_REQUEST,
    403,
    'Cross-origin state-changing requests are not allowed.',
  );
}

function isWebhookPath(path: string): boolean {
  return path === '/api/v1/webhooks' || path.startsWith('/api/v1/webhooks/');
}

// Middleware chặn CSRF trên mọi route ghi bằng kiểm tra Sec-Fetch-Site / Origin / Referer, miễn webhook ký tên (TS §5.1).
export function createCsrfOriginGuard(): MiddlewareHandler<ApiBindings> {
  return async (c, next) => {
    if (READ_METHODS.has(c.req.method.toUpperCase()) || isWebhookPath(c.req.path)) {
      await next();
      return;
    }

    const secFetchSite = c.req.header('sec-fetch-site')?.trim().toLowerCase();
    if (secFetchSite && !ALLOWED_FETCH_SITES.has(secFetchSite)) {
      throwCrossOriginForbidden();
    }

    const expectedOrigin = parseOriginOrNull(c.env.APP_PUBLIC_ORIGIN);
    if (!expectedOrigin) {
      throw new AppError(ERROR_CODE.ERR_INTERNAL, 500, 'Public origin is misconfigured.');
    }

    const originHeader = c.req.header('origin')?.trim();
    if (originHeader !== undefined) {
      if (originHeader === 'null' || parseOriginOrNull(originHeader) !== expectedOrigin) {
        throwCrossOriginForbidden();
      }
      await next();
      return;
    }

    const refererHeader = c.req.header('referer')?.trim();
    if (
      refererHeader !== undefined &&
      refererHeader.length > 0 &&
      parseOriginOrNull(refererHeader) !== expectedOrigin
    ) {
      throwCrossOriginForbidden();
    }

    await next();
  };
}
