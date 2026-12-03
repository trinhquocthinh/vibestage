import { ERROR_CODE, type UserProfileDto } from '@vibestage/contracts';
import { and, asc, eq, gt, isNotNull, sql } from 'drizzle-orm';
import type { SceneRecord } from '@api/features/scenes/application/ports/sceneRepositoryPort.js';
import { createDbClient } from '@api/shared/db/createDbClient.js';
import { productEvents } from '@api/shared/db/schema/ops.js';
import { sessions, users } from '@api/shared/db/schema/users.js';
import { AppError } from '@api/shared/errors/AppError.js';
import type {
  AtomicAccountCreationInput,
  RegistrationRepositoryPort,
} from '../application/ports/authPorts.js';
import { SESSION_TTL_MS } from '../domain/oauthCallbackPolicy.js';

type DbClient = ReturnType<typeof createDbClient>;
const SLIDING_THRESHOLD_MS = 15 * 24 * 60 * 60 * 1000;

function mapUserProfile(row: {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
  readonly avatarUrl: string | null;
  readonly subscriptionPlan: string;
  readonly preferredLocale: string;
  readonly createdAt: string;
}): UserProfileDto {
  return {
    id: row.id,
    email: row.email,
    displayName: row.displayName,
    avatarUrl: row.avatarUrl,
    subscriptionPlan: row.subscriptionPlan === 'pro' ? 'pro' : 'free',
    preferredLocale: row.preferredLocale === 'vi' ? 'vi' : 'en',
    createdAt: row.createdAt,
  };
}

async function querySessionProfile(
  db: DbClient,
  tokenHash: string,
  now: Date,
): Promise<UserProfileDto | null> {
  const nowMs = now.getTime();
  const rows = await db
    .select({
      sessionId: sessions.id,
      expiresAt: sessions.expiresAt,
      id: users.id,
      email: users.email,
      displayName: users.displayName,
      avatarUrl: users.avatarUrl,
      subscriptionPlan: users.subscriptionPlan,
      preferredLocale: users.preferredLocale,
      accountStatus: users.accountStatus,
      createdAt: users.createdAt,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now.toISOString())))
    .limit(1);

  const match = rows[0];
  if (!match) return null;
  if (match.accountStatus === 'suspended') {
    throw new AppError(
      ERROR_CODE.ERR_ACCOUNT_SUSPENDED,
      403,
      'This account has been suspended for policy violations.',
    );
  }
  const expiresAtMs = Date.parse(match.expiresAt);
  if (Number.isFinite(expiresAtMs) && expiresAtMs - nowMs < SLIDING_THRESHOLD_MS) {
    await db
      .update(sessions)
      .set({ expiresAt: new Date(nowMs + SESSION_TTL_MS).toISOString() })
      .where(eq(sessions.id, match.sessionId));
  }
  return mapUserProfile(match);
}

function buildInsertSceneStatement(
  dbBinding: D1Database,
  scene: NonNullable<AtomicAccountCreationInput['promotedScene']>,
): D1PreparedStatement {
  return dbBinding
    .prepare(
      `INSERT INTO scenes (id, owner_id, preset_id, schema_version, title, parameters_json, corner_signature_mode, custom_signature_handle, allow_remix, status, remix_count, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'platform_badge', NULL, 1, ?, 0, ?, ?)`,
    )
    .bind(
      scene.id,
      scene.ownerId,
      scene.presetId,
      scene.schemaVersion,
      scene.title,
      JSON.stringify(scene.parameters),
      scene.status,
      scene.createdAt,
      scene.updatedAt,
    );
}

function buildRegistrationStatements(
  dbBinding: D1Database,
  input: AtomicAccountCreationInput,
): D1PreparedStatement[] {
  const statements: D1PreparedStatement[] = [
    dbBinding
      .prepare(
        `INSERT INTO users (id, email, display_name, avatar_url, subscription_plan, account_status, signup_source, preferred_locale, accepted_terms_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'active', ?, 'en', ?, ?, ?)`,
      )
      .bind(
        input.user.id,
        input.user.email,
        input.user.displayName,
        input.user.avatarUrl,
        input.user.subscriptionPlan,
        input.user.signupSource,
        input.user.acceptedTermsAt,
        input.user.nowIso,
        input.user.nowIso,
      ),
    dbBinding
      .prepare(
        `INSERT INTO oauth_identities (id, user_id, provider, provider_subject, created_at)
         VALUES (?, ?, ?, ?, ?) ON CONFLICT (provider, provider_subject) DO NOTHING`,
      )
      .bind(
        `oid_${crypto.randomUUID()}`,
        input.user.id,
        input.oauthIdentity.provider,
        input.oauthIdentity.providerSubject,
        input.user.nowIso,
      ),
    dbBinding
      .prepare(
        `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)`,
      )
      .bind(
        `ses_${crypto.randomUUID()}`,
        input.user.id,
        input.session.tokenHash,
        input.session.expiresAtIso,
        input.user.nowIso,
      ),
  ];

  if (input.promotedScene) {
    statements.push(buildInsertSceneStatement(dbBinding, input.promotedScene));
  }
  return statements;
}

async function persistRegistrationBatch(
  dbBinding: D1Database,
  input: AtomicAccountCreationInput,
): Promise<{ readonly user: UserProfileDto; readonly promotedScene: SceneRecord | null }> {
  await dbBinding.batch(buildRegistrationStatements(dbBinding, input));
  const promotedScene: SceneRecord | null = input.promotedScene
    ? {
        ...input.promotedScene,
        cornerSignatureMode: 'platform_badge',
        customSignatureHandle: null,
        allowRemix: true,
        remixCount: 0,
        poster: null,
      }
    : null;
  return {
    user: {
      id: input.user.id,
      email: input.user.email,
      displayName: input.user.displayName,
      avatarUrl: input.user.avatarUrl,
      subscriptionPlan: input.user.subscriptionPlan,
      preferredLocale: 'en',
      createdAt: input.user.nowIso,
    },
    promotedScene,
  };
}

// Adapter D1 Drizzle cho luồng hoàn tất đăng ký và đọc phiên người dùng (SPEC-003, SPEC-017).
export function createDrizzleRegistrationRepository(dbBinding: D1Database): RegistrationRepositoryPort {
  const db = createDbClient(dbBinding);
  return {
    async findFirstMeasurementRef(measurementId) {
      const rows = await db
        .select({ ref: productEvents.ref })
        .from(productEvents)
        .where(and(eq(productEvents.measurementId, measurementId), isNotNull(productEvents.ref)))
        .orderBy(asc(productEvents.occurredAt), sql`rowid asc`)
        .limit(1);
      return rows[0]?.ref ?? null;
    },
    async findUserProfileById(userId) {
      const rows = await db
        .select({
          id: users.id,
          email: users.email,
          displayName: users.displayName,
          avatarUrl: users.avatarUrl,
          subscriptionPlan: users.subscriptionPlan,
          preferredLocale: users.preferredLocale,
          createdAt: users.createdAt,
        })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      return rows[0] ? mapUserProfile(rows[0]) : null;
    },
    findSessionUserProfile: (tokenHash, now) => querySessionProfile(db, tokenHash, now),
    async hasProIntentClick(userId) {
      const row = await dbBinding
        .prepare(
          "SELECT 1 AS found FROM product_events WHERE user_id = ?1 AND name = 'pro_intent_clicked' LIMIT 1",
        )
        .bind(userId)
        .first<{ found: number }>();
      return row !== null;
    },
    createAccountWithSessionAtomically: (input) => persistRegistrationBatch(dbBinding, input),
  };
}
