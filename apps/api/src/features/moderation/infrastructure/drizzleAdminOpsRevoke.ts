import type {
  RevokeStageHandleAtomicInput,
  RevokeStageHandleAtomicResult,
} from '../application/ports/adminOpsRepositoryPort.js';
import { buildRevokedTemporaryHandle } from '../domain/adminOpsPolicy.js';

const INSERT_REVOKED_IF_HANDLE_MATCHES_SQL = `INSERT OR IGNORE INTO revoked_handles (
  handle, previous_profile_id, reason, revoked_by_admin_email, created_at
) SELECT ?1, ?2, ?3, ?4, ?5
  WHERE EXISTS (SELECT 1 FROM stage_profiles WHERE id = ?2 AND lower(handle) = lower(?1))`;

const INSERT_AUDIT_IF_HANDLE_MATCHES_SQL = `INSERT INTO admin_audit_log (
  id, admin_email, action, target_type, target_id, note, created_at
) SELECT ?1, ?2, 'handle_revoke', 'stage_profile', ?3, ?4, ?5
  WHERE EXISTS (SELECT 1 FROM stage_profiles WHERE id = ?3 AND lower(handle) = lower(?6))`;

const UPDATE_STAGE_HANDLE_CONDITIONAL_SQL = `UPDATE stage_profiles
  SET handle = ?2,
      status = CASE WHEN status = 'published' THEN 'draft' ELSE status END,
      updated_at = ?3
  WHERE id = ?1 AND lower(handle) = lower(?4)`;

function extractErrorChain(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const cause = 'cause' in error ? (error as { cause?: unknown }).cause : undefined;
  return cause ? `${error.message} ${extractErrorChain(cause)}` : error.message;
}

function isStageHandleUniqueError(error: unknown): boolean {
  const message = extractErrorChain(error).toLowerCase();
  return message.includes('unique') && message.includes('stage_profiles') && message.includes('handle');
}

async function runRevokeBatch(
  db: D1Database,
  input: RevokeStageHandleAtomicInput,
  temporaryHandle: string,
): Promise<boolean> {
  const lowerOriginal = input.originalHandle.toLowerCase();
  const auditNote = `${input.originalHandle} -> ${temporaryHandle}: ${input.reason}`;
  const results = await db.batch([
    db
      .prepare(INSERT_REVOKED_IF_HANDLE_MATCHES_SQL)
      .bind(lowerOriginal, input.profileId, input.reason, input.adminEmail, input.nowIso),
    db
      .prepare(INSERT_AUDIT_IF_HANDLE_MATCHES_SQL)
      .bind(input.auditLogId, input.adminEmail, input.profileId, auditNote, input.nowIso, lowerOriginal),
    db
      .prepare(UPDATE_STAGE_HANDLE_CONDITIONAL_SQL)
      .bind(input.profileId, temporaryHandle, input.nowIso, lowerOriginal),
  ]);
  return (results[2]?.meta.changes ?? 0) > 0;
}

// Thực thi thu hồi handle nguyên tử chống race condition (kiểm lower(handle) khớp) và retry 1 lần khi đụng UNIQUE.
export async function executeRevokeHandleAtomically(
  db: D1Database,
  input: RevokeStageHandleAtomicInput,
): Promise<RevokeStageHandleAtomicResult> {
  try {
    const applied = await runRevokeBatch(db, input, input.temporaryHandle);
    return { applied, temporaryHandle: input.temporaryHandle };
  } catch (error) {
    if (!isStageHandleUniqueError(error)) {
      throw error;
    }
    const retrySuffix = crypto.randomUUID().replace(/-/gu, '').slice(0, 6);
    const retryHandle = buildRevokedTemporaryHandle(input.profileId, retrySuffix);
    const applied = await runRevokeBatch(db, input, retryHandle);
    return { applied, temporaryHandle: retryHandle };
  }
}
