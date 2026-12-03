import type { AdminAuditLogItemDto, QuotaPolicyPlan, QuotaPolicySnapshotDto } from '@vibestage/contracts';
import type {
  AdminOpsRepositoryPort,
  RevocableStageProfileRecord,
  SuspendableUserRecord,
  SuspendUserAccountAtomicInput,
  UpdateQuotaPolicyWithAuditInput,
} from '../application/ports/adminOpsRepositoryPort.js';
import { executeRevokeHandleAtomically } from './drizzleAdminOpsRevoke.js';

interface QuotaPolicyRow {
  readonly plan: QuotaPolicyPlan;
  readonly max_daily_social_exports: number;
  readonly max_active_stage_blocks: number;
  readonly max_carousel_slides: number;
  readonly max_upload_bytes: number;
  readonly max_daily_exports_per_network: number;
  readonly updated_at: string;
}

interface AuditLogRow {
  readonly id: string;
  readonly admin_email: string;
  readonly action: string;
  readonly target_type: string;
  readonly target_id: string;
  readonly note: string | null;
  readonly created_at: string;
}

const QUOTA_COLS =
  'plan, max_daily_social_exports, max_active_stage_blocks, max_carousel_slides, max_upload_bytes, max_daily_exports_per_network, updated_at';

const INSERT_AUDIT_SQL =
  'INSERT INTO admin_audit_log (id, admin_email, action, target_type, target_id, note, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)';

const UPDATE_QUOTA_SQL = `UPDATE quota_policies
  SET max_daily_social_exports = ?2, max_active_stage_blocks = ?3, max_carousel_slides = ?4,
      max_upload_bytes = ?5, max_daily_exports_per_network = ?6, updated_at = ?7
  WHERE plan = ?1`;

function mapQuotaPolicyRow(row: QuotaPolicyRow): QuotaPolicySnapshotDto {
  return {
    plan: row.plan,
    maxDailySocialExports: row.max_daily_social_exports,
    maxActiveStageBlocks: row.max_active_stage_blocks,
    maxCarouselSlides: row.max_carousel_slides,
    maxUploadBytes: row.max_upload_bytes,
    maxDailyExportsPerNetwork: row.max_daily_exports_per_network,
    updatedAt: row.updated_at,
  };
}

function mapAuditLogRow(row: AuditLogRow): AdminAuditLogItemDto {
  return {
    id: row.id,
    adminEmail: row.admin_email,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id,
    note: row.note,
    createdAt: row.created_at,
  };
}

async function queryUserWithIdentities(
  db: D1Database,
  userId: string,
): Promise<SuspendableUserRecord | null> {
  const user = await db
    .prepare('SELECT id, account_status FROM users WHERE id = ?1 LIMIT 1')
    .bind(userId)
    .first<{ id: string; account_status: string }>();
  if (!user) return null;

  const ids = await db
    .prepare('SELECT provider, provider_subject FROM oauth_identities WHERE user_id = ?1')
    .bind(userId)
    .all<{ provider: string; provider_subject: string }>();

  return {
    id: user.id,
    accountStatus: user.account_status,
    identities: ids.results.map((r) => ({ provider: r.provider, providerSubject: r.provider_subject })),
  };
}

async function executeUpdateQuotaPolicy(
  db: D1Database,
  input: UpdateQuotaPolicyWithAuditInput,
): Promise<QuotaPolicySnapshotDto> {
  const p = input.updatedPolicy;
  await db.batch([
    db
      .prepare(UPDATE_QUOTA_SQL)
      .bind(
        p.plan,
        p.maxDailySocialExports,
        p.maxActiveStageBlocks,
        p.maxCarouselSlides,
        p.maxUploadBytes,
        p.maxDailyExportsPerNetwork,
        p.updatedAt,
      ),
    db
      .prepare(INSERT_AUDIT_SQL)
      .bind(
        input.auditLogId,
        input.adminEmail,
        'quota_policy_update',
        'quota_policy',
        p.plan,
        input.auditNote,
        p.updatedAt,
      ),
  ]);
  return p;
}

async function executeSuspendAccount(db: D1Database, input: SuspendUserAccountAtomicInput): Promise<void> {
  const stmts: D1PreparedStatement[] = [
    db
      .prepare("UPDATE users SET account_status = 'suspended', updated_at = ?2 WHERE id = ?1")
      .bind(input.userId, input.nowIso),
    db
      .prepare("UPDATE stage_profiles SET status = 'suspended', updated_at = ?2 WHERE owner_id = ?1")
      .bind(input.userId, input.nowIso),
    db
      .prepare("UPDATE scenes SET status = 'suspended', updated_at = ?2 WHERE owner_id = ?1")
      .bind(input.userId, input.nowIso),
    db.prepare('DELETE FROM sessions WHERE user_id = ?1').bind(input.userId),
  ];

  for (const id of input.blockedIdentities) {
    stmts.push(
      db
        .prepare(
          'INSERT OR IGNORE INTO blocked_identities (provider, provider_subject_hash, reason, blocked_at) VALUES (?1, ?2, ?3, ?4)',
        )
        .bind(id.provider, id.providerSubjectHash, input.reason, input.nowIso),
    );
  }

  stmts.push(
    db
      .prepare(INSERT_AUDIT_SQL)
      .bind(
        input.auditLogId,
        input.adminEmail,
        'user_suspend',
        'user',
        input.userId,
        input.reason,
        input.nowIso,
      ),
  );
  await db.batch(stmts);
}

// Adapter D1 thực thi nguyên tử các lệnh vận hành mở rộng của Admin S9 (TC-068, TC-069, TC-072, SPEC-019).
export function createDrizzleAdminOpsRepository(db: D1Database): AdminOpsRepositoryPort {
  return {
    async listQuotaPolicies() {
      const sql = `SELECT ${QUOTA_COLS} FROM quota_policies ORDER BY CASE plan WHEN 'guest' THEN 1 WHEN 'free' THEN 2 WHEN 'pro' THEN 3 ELSE 4 END`;
      const res = await db.prepare(sql).all<QuotaPolicyRow>();
      return res.results.map(mapQuotaPolicyRow);
    },
    async findQuotaPolicyByPlan(plan) {
      const row = await db
        .prepare(`SELECT ${QUOTA_COLS} FROM quota_policies WHERE plan = ?1 LIMIT 1`)
        .bind(plan)
        .first<QuotaPolicyRow>();
      return row ? mapQuotaPolicyRow(row) : null;
    },
    updateQuotaPolicyWithAudit: (input) => executeUpdateQuotaPolicy(db, input),
    findUserWithIdentities: (userId) => queryUserWithIdentities(db, userId),
    suspendUserAccountAtomically: (input) => executeSuspendAccount(db, input),
    async findStageProfileForRevoke(profileId): Promise<RevocableStageProfileRecord | null> {
      const row = await db
        .prepare('SELECT id, handle, status FROM stage_profiles WHERE id = ?1 LIMIT 1')
        .bind(profileId)
        .first<RevocableStageProfileRecord>();
      return row ?? null;
    },
    async isStageHandleTaken(handle): Promise<boolean> {
      const row = await db
        .prepare('SELECT 1 AS found FROM stage_profiles WHERE lower(handle) = lower(?1) LIMIT 1')
        .bind(handle)
        .first<{ found: number }>();
      return row !== null;
    },
    revokeStageHandleAtomically: (input) => executeRevokeHandleAtomically(db, input),
    async listAdminAuditLogs(limit) {
      const res = await db
        .prepare(
          'SELECT id, admin_email, action, target_type, target_id, note, created_at FROM admin_audit_log ORDER BY created_at DESC LIMIT ?1',
        )
        .bind(limit)
        .all<AuditLogRow>();
      return res.results.map(mapAuditLogRow);
    },
  };
}
