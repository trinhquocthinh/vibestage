import { ERROR_CODE } from '@vibestage/contracts';
import { AppError } from '../errors/AppError.js';
import { resolveOptionalActor } from './resolveOptionalActor.js';

export interface AuthenticatedActor {
  readonly userId: string;
  readonly subscriptionPlan: 'free' | 'pro';
}

// Giải mã danh tính phiên bắt buộc từ cookie vs_session trên D1; tuyệt đối không đọc actorId/plan từ body (BR-018).
export async function resolveAuthenticatedActor(
  dbBinding: D1Database,
  cookieHeader: string | undefined,
  now: Date = new Date(),
): Promise<AuthenticatedActor> {
  const actor = await resolveOptionalActor(dbBinding, cookieHeader, now);
  if (actor.kind !== 'member') {
    throw new AppError(
      ERROR_CODE.ERR_UNAUTHORIZED,
      401,
      'Authentication is required to perform this action.',
    );
  }

  return {
    userId: actor.userId,
    subscriptionPlan: actor.plan,
  };
}
