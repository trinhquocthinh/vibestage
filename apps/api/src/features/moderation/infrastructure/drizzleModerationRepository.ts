import {
  ABUSE_REPORT_STATUS,
  ABUSE_REPORT_TARGET_TYPE,
  type AbuseReportDto,
  type AbuseReportReason,
  type AbuseReportStatus,
  type AbuseReportTargetType,
} from '@vibestage/contracts';
import type {
  AdminAbuseReportRecord,
  ConsumeAbuseRateLimitInput,
  CreateAbuseReportRecordInput,
  ModerationRepositoryPort,
  PublishedAbuseTarget,
  ResolveAbuseReportAtomicInput,
} from '../application/ports/moderationRepositoryPort.js';

interface AbuseReportRow {
  readonly id: string;
  readonly target_type: AbuseReportTargetType;
  readonly target_id: string;
  readonly reason: AbuseReportReason;
  readonly details: string | null;
  readonly status: AbuseReportStatus;
  readonly resolution_note: string | null;
  readonly resolved_by_admin_email: string | null;
  readonly created_at: string;
  readonly resolved_at: string | null;
}

interface AdminAbuseReportRow extends AbuseReportRow {
  readonly target_label: string | null;
  readonly target_status: string | null;
  readonly target_owner_id: string | null;
  readonly target_owner_account_status: string | null;
}

const RATE_LIMIT_UPSERT_SQL = `INSERT INTO rate_limit_buckets (bucket_key, window_start_epoch, hit_count)
VALUES (?1, ?2, 1)
ON CONFLICT(bucket_key, window_start_epoch) DO UPDATE SET
  hit_count = rate_limit_buckets.hit_count + 1
WHERE rate_limit_buckets.hit_count < ?3
RETURNING hit_count`;

const INSERT_REPORT_SQL = `INSERT INTO abuse_reports (
  id, target_type, target_id, reason, details, reporter_fingerprint_hash, status, created_at
) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'open', ?7)`;

const SELECT_REPORT_COLUMNS = `r.id, r.target_type, r.target_id, r.reason, r.details, r.status,
  r.resolution_note, r.resolved_by_admin_email, r.created_at, r.resolved_at`;

const LIST_REPORTS_BASE_SQL = `SELECT ${SELECT_REPORT_COLUMNS},
  CASE
    WHEN r.target_type = 'stage_profile' THEN COALESCE(sp.handle, sp.display_name)
    WHEN r.target_type = 'scene' THEN sc.title
    ELSE NULL
  END AS target_label,
  CASE
    WHEN r.target_type = 'stage_profile' THEN sp.status
    WHEN r.target_type = 'scene' THEN sc.status
    ELSE NULL
  END AS target_status,
  COALESCE(sp.owner_id, sc.owner_id) AS target_owner_id,
  u.account_status AS target_owner_account_status
FROM abuse_reports r
LEFT JOIN stage_profiles sp ON r.target_type = 'stage_profile' AND sp.id = r.target_id
LEFT JOIN scenes sc ON r.target_type = 'scene' AND sc.id = r.target_id
LEFT JOIN users u ON u.id = COALESCE(sp.owner_id, sc.owner_id)
WHERE r.status = ?1`;

const SELECT_REPORT_BY_ID_SQL = `SELECT ${SELECT_REPORT_COLUMNS} FROM abuse_reports r WHERE r.id = ?1 LIMIT 1`;

const SUSPEND_STAGE_IF_OPEN_SQL = `UPDATE stage_profiles
SET status = 'suspended', updated_at = ?2
WHERE id = ?1 AND EXISTS (SELECT 1 FROM abuse_reports WHERE id = ?3 AND status = 'open')`;

const SUSPEND_SCENE_IF_OPEN_SQL = `UPDATE scenes
SET status = 'suspended', updated_at = ?2
WHERE id = ?1 AND EXISTS (SELECT 1 FROM abuse_reports WHERE id = ?3 AND status = 'open')`;

const INSERT_AUDIT_IF_OPEN_SQL = `INSERT INTO admin_audit_log (
  id, admin_email, action, target_type, target_id, note, created_at
) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7
WHERE EXISTS (SELECT 1 FROM abuse_reports WHERE id = ?8 AND status = 'open')`;

const UPDATE_REPORT_IF_OPEN_SQL = `UPDATE abuse_reports
SET status = ?2, resolution_note = ?3, resolved_by_admin_email = ?4, resolved_at = ?5
WHERE id = ?1 AND status = 'open'`;

function mapReportRow(row: AbuseReportRow): AbuseReportDto {
  return {
    id: row.id,
    targetType: row.target_type,
    targetId: row.target_id,
    reason: row.reason,
    details: row.details,
    status: row.status,
    resolutionNote: row.resolution_note,
    resolvedByAdminEmail: row.resolved_by_admin_email,
    createdAt: row.created_at,
    resolvedAt: row.resolved_at,
  };
}

async function consumeRateLimitBucket(
  dbBinding: D1Database,
  input: ConsumeAbuseRateLimitInput,
): Promise<boolean> {
  if (input.maxHitsPerWindow <= 0) return false;
  const hit = await dbBinding
    .prepare(RATE_LIMIT_UPSERT_SQL)
    .bind(input.bucketKey, input.windowStartEpoch, input.maxHitsPerWindow)
    .first<{ hit_count: number }>();
  return hit !== null;
}

async function findPublishedModerationTarget(
  dbBinding: D1Database,
  targetType: AbuseReportTargetType,
  targetIdOrHandle: string,
): Promise<PublishedAbuseTarget | null> {
  const sql =
    targetType === ABUSE_REPORT_TARGET_TYPE.STAGE_PROFILE
      ? "SELECT id FROM stage_profiles WHERE (id = ?1 OR lower(handle) = lower(?1)) AND status = 'published' LIMIT 1"
      : "SELECT id FROM scenes WHERE id = ?1 AND status = 'published' LIMIT 1";
  const match = await dbBinding.prepare(sql).bind(targetIdOrHandle).first<{ id: string }>();
  return match ? { targetType, targetId: match.id } : null;
}

async function insertAbuseReportRow(
  dbBinding: D1Database,
  input: CreateAbuseReportRecordInput,
): Promise<AbuseReportDto> {
  await dbBinding
    .prepare(INSERT_REPORT_SQL)
    .bind(
      input.id,
      input.targetType,
      input.targetId,
      input.reason,
      input.details,
      input.reporterFingerprintHash,
      input.createdAt,
    )
    .run();

  return {
    id: input.id,
    targetType: input.targetType,
    targetId: input.targetId,
    reason: input.reason,
    details: input.details,
    status: ABUSE_REPORT_STATUS.OPEN,
    resolutionNote: null,
    resolvedByAdminEmail: null,
    createdAt: input.createdAt,
    resolvedAt: null,
  };
}

async function queryAdminAbuseReports(
  dbBinding: D1Database,
  status: AbuseReportStatus,
): Promise<readonly AdminAbuseReportRecord[]> {
  const orderClause =
    status === ABUSE_REPORT_STATUS.OPEN
      ? 'ORDER BY r.created_at ASC LIMIT 200'
      : 'ORDER BY COALESCE(r.resolved_at, r.created_at) DESC, r.created_at DESC LIMIT 200';
  const result = await dbBinding
    .prepare(`${LIST_REPORTS_BASE_SQL} ${orderClause}`)
    .bind(status)
    .all<AdminAbuseReportRow>();
  return result.results.map((row) => ({
    ...mapReportRow(row),
    targetLabel: row.target_label,
    targetStatus: row.target_status,
    targetOwnerId: row.target_owner_id,
    targetOwnerAccountStatus: row.target_owner_account_status,
  }));
}

async function executeAtomicResolve(
  dbBinding: D1Database,
  input: ResolveAbuseReportAtomicInput,
): Promise<AbuseReportDto | null> {
  const statements: D1PreparedStatement[] = [];
  if (input.shouldSuspendTarget) {
    const suspendSql =
      input.targetType === ABUSE_REPORT_TARGET_TYPE.STAGE_PROFILE
        ? SUSPEND_STAGE_IF_OPEN_SQL
        : SUSPEND_SCENE_IF_OPEN_SQL;
    statements.push(dbBinding.prepare(suspendSql).bind(input.targetId, input.resolvedAt, input.reportId));
  }

  statements.push(
    dbBinding
      .prepare(INSERT_AUDIT_IF_OPEN_SQL)
      .bind(
        input.auditLogId,
        input.resolvedByAdminEmail,
        input.auditAction,
        input.targetType,
        input.targetId,
        input.resolutionNote,
        input.resolvedAt,
        input.reportId,
      ),
    dbBinding
      .prepare(UPDATE_REPORT_IF_OPEN_SQL)
      .bind(
        input.reportId,
        input.nextStatus,
        input.resolutionNote,
        input.resolvedByAdminEmail,
        input.resolvedAt,
      ),
  );

  const batchResults = await dbBinding.batch(statements);
  const updateResult = batchResults[batchResults.length - 1];
  if (!updateResult || (updateResult.meta.changes ?? 0) === 0) return null;

  const row = await dbBinding.prepare(SELECT_REPORT_BY_ID_SQL).bind(input.reportId).first<AbuseReportRow>();
  return row ? mapReportRow(row) : null;
}

// Adapter D1 cho kiểm duyệt báo cáo vi phạm: rate-limit nguyên tử và xử lý batch chống race condition (SPEC-013).
export function createDrizzleModerationRepository(dbBinding: D1Database): ModerationRepositoryPort {
  return {
    consumeAbuseRateLimit: (input) => consumeRateLimitBucket(dbBinding, input),
    findPublishedTarget: (targetType, targetIdOrHandle) =>
      findPublishedModerationTarget(dbBinding, targetType, targetIdOrHandle),
    createAbuseReport: (input) => insertAbuseReportRow(dbBinding, input),
    listAdminAbuseReports: (status) => queryAdminAbuseReports(dbBinding, status),
    findAbuseReportById: async (reportId) => {
      const row = await dbBinding.prepare(SELECT_REPORT_BY_ID_SQL).bind(reportId).first<AbuseReportRow>();
      return row ? mapReportRow(row) : null;
    },
    resolveAbuseReportAtomically: (input) => executeAtomicResolve(dbBinding, input),
  };
}
