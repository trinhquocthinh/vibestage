import { ERROR_CODE } from '@vibestage/contracts';
import { and, eq, gt } from 'drizzle-orm';
import { createDbClient } from '../db/createDbClient.js';
import { sessions, users } from '../db/schema/users.js';
import { AppError } from '../errors/AppError.js';
import { hashSessionToken, parseCookieValue, SESSION_COOKIE_NAME } from './hashSessionToken.js';

export type OptionalActor =
  | { readonly kind: 'guest'; readonly plan: 'guest'; readonly userId: null }
  | { readonly kind: 'member'; readonly plan: 'free' | 'pro'; readonly userId: string };

const GUEST_ACTOR: OptionalActor = {
  kind: 'guest',
  plan: 'guest',
  userId: null,
};

// Giải mã danh tính tùy chọn từ cookie vs_session: trả guest khi thiếu/hết hạn phiên, ném 403 nếu tài khoản bị khóa.
export async function resolveOptionalActor(
  dbBinding: D1Database,
  cookieHeader: string | undefined,
  now: Date = new Date(),
): Promise<OptionalActor> {
  const rawToken = parseCookieValue(cookieHeader, SESSION_COOKIE_NAME);
  if (!rawToken) {
    return GUEST_ACTOR;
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
    return GUEST_ACTOR;
  }

  if (match.accountStatus === 'suspended') {
    throw new AppError(
      ERROR_CODE.ERR_ACCOUNT_SUSPENDED,
      403,
      'This account has been suspended for policy violations.',
    );
  }

  return {
    kind: 'member',
    plan: match.subscriptionPlan === 'pro' ? 'pro' : 'free',
    userId: match.userId,
  };
}
