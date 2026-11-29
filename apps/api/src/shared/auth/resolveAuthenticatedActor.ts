import { ERROR_CODE } from '@vibestage/contracts';
import { and, eq, gt } from 'drizzle-orm';
import { createDbClient } from '../db/createDbClient.js';
import { sessions, users } from '../db/schema/users.js';
import { AppError } from '../errors/AppError.js';
import { hashSessionToken, parseCookieValue, SESSION_COOKIE_NAME } from './hashSessionToken.js';

export interface AuthenticatedActor {
  readonly userId: string;
  readonly subscriptionPlan: 'free' | 'pro';
}

// Giải mã danh tính phiên từ cookie vs_session trên D1; tuyệt đối không đọc actorId/plan từ body (BR-018).
export async function resolveAuthenticatedActor(
  dbBinding: D1Database,
  cookieHeader: string | undefined,
  now: Date = new Date(),
): Promise<AuthenticatedActor> {
  const rawToken = parseCookieValue(cookieHeader, SESSION_COOKIE_NAME);
  if (!rawToken) {
    throw new AppError(
      ERROR_CODE.ERR_UNAUTHORIZED,
      401,
      'Authentication is required to perform this action.',
    );
  }

  const tokenHash = await hashSessionToken(rawToken);
  const db = createDbClient(dbBinding);
  const nowIso = now.toISOString();

  const rows = await db
    .select({
      userId: users.id,
      subscriptionPlan: users.subscriptionPlan,
      accountStatus: users.accountStatus,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, nowIso)))
    .limit(1);

  const match = rows[0];
  if (!match) {
    throw new AppError(
      ERROR_CODE.ERR_UNAUTHORIZED,
      401,
      'Authentication is required to perform this action.',
    );
  }

  if (match.accountStatus === 'suspended') {
    throw new AppError(
      ERROR_CODE.ERR_ACCOUNT_SUSPENDED,
      403,
      'This account has been suspended for policy violations.',
    );
  }

  return {
    userId: match.userId,
    subscriptionPlan: match.subscriptionPlan === 'pro' ? 'pro' : 'free',
  };
}
