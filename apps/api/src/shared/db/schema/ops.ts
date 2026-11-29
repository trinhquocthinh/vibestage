import { sql } from 'drizzle-orm';
import { check, index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { users } from './users.js';

// Nhóm bảng vận hành: hạn mức ngày, kiểm duyệt, rate-limit, webhook thanh toán, phễu & waitlist.
export const dailyExportQuotas = sqliteTable(
  'daily_export_quotas',
  {
    actorKey: text('actor_key').notNull(),
    utcDate: text('utc_date').notNull(),
    exportCount: integer('export_count').notNull().default(0),
    lastExportTokenHash: text('last_export_token_hash'),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.actorKey, table.utcDate] }),
    index('idx_quotas_date').on(table.utcDate),
  ],
);

export const abuseReports = sqliteTable(
  'abuse_reports',
  {
    id: text('id').primaryKey(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id').notNull(),
    reason: text('reason').notNull(),
    details: text('details'),
    reporterFingerprintHash: text('reporter_fingerprint_hash').notNull(),
    status: text('status').notNull(),
    resolutionNote: text('resolution_note'),
    resolvedByAdminEmail: text('resolved_by_admin_email'),
    createdAt: text('created_at').notNull(),
    resolvedAt: text('resolved_at'),
  },
  (table) => [
    index('idx_abuse_status_created').on(table.status, table.createdAt),
    check('chk_abuse_target_type', sql`${table.targetType} IN ('stage_profile', 'scene')`),
    check('chk_abuse_status', sql`${table.status} IN ('open', 'actioned_suspended', 'dismissed')`),
  ],
);

export const rateLimitBuckets = sqliteTable(
  'rate_limit_buckets',
  {
    bucketKey: text('bucket_key').notNull(),
    windowStartEpoch: integer('window_start_epoch').notNull(),
    hitCount: integer('hit_count').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.bucketKey, table.windowStartEpoch] }),
    index('idx_ratelimit_window').on(table.windowStartEpoch),
  ],
);

export const subscriptionEvents = sqliteTable(
  'subscription_events',
  {
    externalEventId: text('external_event_id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    eventType: text('event_type').notNull(),
    processedAt: text('processed_at').notNull(),
  },
  (table) => [index('idx_sub_events_user').on(table.userId)],
);

export const productEvents = sqliteTable(
  'product_events',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    measurementId: text('measurement_id').notNull(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    presetId: text('preset_id'),
    ref: text('ref'),
    elapsedMs: integer('elapsed_ms'),
    occurredAt: text('occurred_at').notNull(),
    utcDate: text('utc_date').notNull(),
  },
  (table) => [
    index('idx_events_date_name').on(table.utcDate, table.name),
    index('idx_events_measurement').on(table.measurementId),
    check(
      'chk_product_events_name',
      sql`${table.name} IN ('preset_opened','param_changed_first','social_export_committed','scene_saved','signup_completed','stage_published','remix_clicked','remix_completed','pro_intent_clicked','badge_clicked')`,
    ),
  ],
);

export const waitlistSignups = sqliteTable('waitlist_signups', {
  email: text('email').primaryKey(),
  consentedAt: text('consented_at').notNull(),
  ref: text('ref'),
  invitedAt: text('invited_at'),
});

export const blockedIdentities = sqliteTable(
  'blocked_identities',
  {
    provider: text('provider').notNull(),
    providerSubjectHash: text('provider_subject_hash').notNull(),
    reason: text('reason').notNull(),
    blockedAt: text('blocked_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.provider, table.providerSubjectHash] })],
);

export const adminAuditLog = sqliteTable(
  'admin_audit_log',
  {
    id: text('id').primaryKey(),
    adminEmail: text('admin_email').notNull(),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id').notNull(),
    note: text('note'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_audit_created').on(table.createdAt)],
);
