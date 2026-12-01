import type { OAuthProvider } from '@vibestage/contracts';
import { and, eq, sql } from 'drizzle-orm';
import { createDbClient } from '@api/shared/db/createDbClient.js';
import { blockedIdentities } from '@api/shared/db/schema/ops.js';
import { oauthIdentities, sessions, users } from '@api/shared/db/schema/users.js';
import type { AccountLookupRecord, SessionRepositoryPort } from '../application/ports/authPorts.js';

type DbClient = ReturnType<typeof createDbClient>;

function toAccountStatus(raw: string): 'active' | 'suspended' {
  return raw === 'suspended' ? 'suspended' : 'active';
}

async function queryBlockedIdentity(
  db: DbClient,
  provider: OAuthProvider,
  providerSubjectHash: string,
): Promise<boolean> {
  const rows = await db
    .select({ provider: blockedIdentities.provider })
    .from(blockedIdentities)
    .where(
      and(
        eq(blockedIdentities.provider, provider),
        eq(blockedIdentities.providerSubjectHash, providerSubjectHash),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

async function queryIdentityAccount(
  db: DbClient,
  provider: OAuthProvider,
  providerSubject: string,
): Promise<AccountLookupRecord | null> {
  const rows = await db
    .select({ userId: users.id, accountStatus: users.accountStatus })
    .from(oauthIdentities)
    .innerJoin(users, eq(oauthIdentities.userId, users.id))
    .where(and(eq(oauthIdentities.provider, provider), eq(oauthIdentities.providerSubject, providerSubject)))
    .limit(1);
  const match = rows[0];
  return match ? { userId: match.userId, accountStatus: toAccountStatus(match.accountStatus) } : null;
}

async function queryUserByEmail(db: DbClient, email: string): Promise<AccountLookupRecord | null> {
  const normalized = email.trim().toLowerCase();
  const rows = await db
    .select({ userId: users.id, accountStatus: users.accountStatus })
    .from(users)
    .where(sql`lower(${users.email}) = ${normalized}`)
    .limit(1);
  const match = rows[0];
  return match ? { userId: match.userId, accountStatus: toAccountStatus(match.accountStatus) } : null;
}

async function removeActiveSession(db: DbClient, tokenHash: string, nowIso: string): Promise<boolean> {
  const rows = await db
    .select({ id: sessions.id, expiresAt: sessions.expiresAt })
    .from(sessions)
    .where(eq(sessions.tokenHash, tokenHash))
    .limit(1);
  const match = rows[0];
  if (!match) {
    return false;
  }
  await db.delete(sessions).where(eq(sessions.id, match.id));
  return match.expiresAt > nowIso;
}

// Adapter D1 Drizzle quản lý tra cứu danh tính, blocked_identities và bảng sessions (TS §5.1).
export function createDrizzleSessionRepository(dbBinding: D1Database): SessionRepositoryPort {
  const db = createDbClient(dbBinding);
  return {
    isIdentityBlocked: (provider, providerSubjectHash) =>
      queryBlockedIdentity(db, provider, providerSubjectHash),
    findIdentityAccount: (provider, providerSubject) => queryIdentityAccount(db, provider, providerSubject),
    findUserByVerifiedEmail: (email) => queryUserByEmail(db, email),
    async linkOAuthIdentity({ userId, provider, providerSubject, nowIso }) {
      await db
        .insert(oauthIdentities)
        .values({ id: `oid_${crypto.randomUUID()}`, userId, provider, providerSubject, createdAt: nowIso })
        .onConflictDoNothing();
    },
    async createSession({ userId, tokenHash, expiresAtIso, nowIso }) {
      await db.insert(sessions).values({
        id: `ses_${crypto.randomUUID()}`,
        userId,
        tokenHash,
        expiresAt: expiresAtIso,
        createdAt: nowIso,
      });
    },
    deleteActiveSessionByTokenHash: (tokenHash, nowIso) => removeActiveSession(db, tokenHash, nowIso),
  };
}
