import type { MiddlewareHandler } from 'hono';
import { ERROR_CODE } from '@vibestage/contracts';
import type { ApiBindings } from '@api/features/health/presentation/healthRoutes.js';
import { resolveAuthenticatedActor, type AuthenticatedActor } from '../auth/resolveAuthenticatedActor.js';
import { AppError } from '../errors/AppError.js';

// Middleware bắt buộc xác thực qua cookie vs_session (D1) và gắn actor đã xác minh vào context Hono (BR-018).
export const requireSessionAuth: MiddlewareHandler<ApiBindings> = async (c, next) => {
  const actor = await resolveAuthenticatedActor(c.env.DB, c.req.header('cookie'));
  c.set('actor', actor);
  await next();
};

// Trích xuất actor đã được requireSessionAuth xác minh; ném 401 nếu route chưa gắn middleware xác thực.
export function getAuthenticatedActor(c: {
  get: (key: 'actor') => AuthenticatedActor | undefined;
}): AuthenticatedActor {
  const actor = c.get('actor');
  if (!actor) {
    throw new AppError(
      ERROR_CODE.ERR_UNAUTHORIZED,
      401,
      'Authentication is required to perform this action.',
    );
  }
  return actor;
}
