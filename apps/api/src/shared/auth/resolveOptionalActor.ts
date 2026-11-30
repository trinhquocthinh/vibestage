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

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SESSION_SLIDING_THRESHOLD_MS = 15 * 24 * 60 * 60 * 1000;

// Giải mã danh tính tùy chọn từ cookie vs_session: gia hạn trượt 30 ngày khi còn < 15 ngày, ném 403 nếu bị khóa.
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
  const nowMs = now.getTime();
  const nowIso = now.toISOString();

  const rows = await db
    .select({
      sessionId: sessions.id,
      expiresAt: sessions.expiresAt,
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

  const expiresAtMs = Date.parse(match.expiresAt);
  if (Number.isFinite(expiresAtMs) && expiresAtMs - nowMs < SESSION_SLIDING_THRESHOLD_MS) {
    await db
      .update(sessions)
      .set({ expiresAt: new Date(nowMs + SESSION_TTL_MS).toISOString() })
      .where(eq(sessions.id, match.sessionId));
  }

  return {
    kind: 'member',
    plan: match.subscriptionPlan === 'pro' ? 'pro' : 'free',
    userId: match.userId,
  };
}
