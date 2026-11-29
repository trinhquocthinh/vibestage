import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

// Nhóm bảng định danh, xác thực và chính sách hạn mức mềm (BR-011, BR-012, BR-018, BR-042).
export const quotaPolicies = sqliteTable('quota_policies', {
  plan: text('plan').primaryKey(),
  maxDailySocialExports: integer('max_daily_social_exports').notNull(),
  maxActiveStageBlocks: integer('max_active_stage_blocks').notNull(),
  maxCarouselSlides: integer('max_carousel_slides').notNull(),
  maxUploadBytes: integer('max_upload_bytes').notNull(),
  maxDailyExportsPerNetwork: integer('max_daily_exports_per_network').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const users = sqliteTable(
  'users',
  {
    id: text('id').primaryKey(),
    email: text('email').notNull().unique(),
    displayName: text('display_name').notNull(),
    avatarUrl: text('avatar_url'),
    subscriptionPlan: text('subscription_plan')
      .notNull()
      .references(() => quotaPolicies.plan),
    subscriptionExpiresAt: text('subscription_expires_at'),
    accountStatus: text('account_status').notNull().default('active'),
    signupSource: text('signup_source'),
    preferredLocale: text('preferred_locale').notNull().default('en'),
    acceptedTermsAt: text('accepted_terms_at').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_users_email').on(table.email),
    check('chk_users_plan', sql`${table.subscriptionPlan} IN ('free', 'pro')`),
    check('chk_users_account_status', sql`${table.accountStatus} IN ('active', 'suspended')`),
    check('chk_users_locale', sql`${table.preferredLocale} IN ('en', 'vi')`),
  ],
);

export const oauthIdentities = sqliteTable(
  'oauth_identities',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    providerSubject: text('provider_subject').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('idx_oauth_user').on(table.userId),
    uniqueIndex('uq_oauth_provider_subject').on(table.provider, table.providerSubject),
    check('chk_oauth_provider', sql`${table.provider} IN ('github', 'google')`),
  ],
);

export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: text('expires_at').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_sessions_user').on(table.userId), index('idx_sessions_expires').on(table.expiresAt)],
);
