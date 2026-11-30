import type { SubscriptionPlan } from '@vibestage/contracts';
import { and, eq } from 'drizzle-orm';
import { createDbClient } from '@api/shared/db/createDbClient.js';
import { dailyExportQuotas } from '@api/shared/db/schema/ops.js';
import { quotaPolicies } from '@api/shared/db/schema/users.js';
import type {
  CommitDailyExportInput,
  CommitDailyExportResult,
  QuotaPolicyRecord,
  SocialExportQuotaRepositoryPort,
} from '../application/ports/socialExportQuotaRepositoryPort.js';

interface QuotaCountRow {
  readonly export_count: number;
  readonly last_export_token_hash: string | null;
}
interface DualCommitRow {
  readonly actor_key: string;
  readonly export_count: number;
}

const ATOMIC_COMMIT_SQL = `INSERT INTO daily_export_quotas (actor_key, utc_date, export_count, last_export_token_hash, updated_at)
VALUES (?1, ?2, 1, ?3, ?4)
ON CONFLICT(actor_key, utc_date) DO UPDATE SET
  export_count = daily_export_quotas.export_count + 1,
  last_export_token_hash = excluded.last_export_token_hash,
  updated_at = excluded.updated_at
WHERE daily_export_quotas.export_count < ?5
  AND (daily_export_quotas.last_export_token_hash IS NULL OR daily_export_quotas.last_export_token_hash != ?3)
RETURNING export_count, last_export_token_hash`;

const ATOMIC_DUAL_COMMIT_SQL = `INSERT INTO daily_export_quotas (actor_key, utc_date, export_count, last_export_token_hash, updated_at)
SELECT key_col, ?2, 1, CASE WHEN key_col = ?1 THEN ?3 ELSE NULL END, ?4
FROM (SELECT ?1 AS key_col UNION ALL SELECT ?6 AS key_col)
WHERE COALESCE((SELECT export_count FROM daily_export_quotas WHERE actor_key = ?1 AND utc_date = ?2), 0) < ?5
  AND COALESCE((SELECT export_count FROM daily_export_quotas WHERE actor_key = ?6 AND utc_date = ?2), 0) < ?7
  AND COALESCE((SELECT last_export_token_hash FROM daily_export_quotas WHERE actor_key = ?1 AND utc_date = ?2), '') != ?3
ON CONFLICT(actor_key, utc_date) DO UPDATE SET
  export_count = daily_export_quotas.export_count + 1,
  last_export_token_hash = COALESCE(excluded.last_export_token_hash, daily_export_quotas.last_export_token_hash),
  updated_at = excluded.updated_at
RETURNING actor_key, export_count`;

const SELECT_ROW_SQL = `SELECT export_count, last_export_token_hash FROM daily_export_quotas WHERE actor_key = ?1 AND utc_date = ?2 LIMIT 1`;

const readRow = (db: D1Database, actorKey: string, utcDate: string) =>
  db.prepare(SELECT_ROW_SQL).bind(actorKey, utcDate).first<QuotaCountRow>();

function toResult(
  status: CommitDailyExportResult['status'],
  exportCount: number,
  networkExportCount?: number,
): CommitDailyExportResult {
  return networkExportCount !== undefined
    ? { status, exportCount, networkExportCount }
    : { status, exportCount };
}

async function resolveFallback(
  db: D1Database,
  input: CommitDailyExportInput,
  preRead?: QuotaCountRow | null,
): Promise<CommitDailyExportResult> {
  const current = preRead !== undefined ? preRead : await readRow(db, input.actorKey, input.utcDate);
  const netRow = input.networkKey ? await readRow(db, input.networkKey, input.utcDate) : null;
  if (current && current.last_export_token_hash === input.tokenHash) {
    return toResult(
      'idempotent_replay',
      current.export_count,
      input.networkKey ? (netRow?.export_count ?? 0) : undefined,
    );
  }
  const actorCount = current?.export_count ?? input.maxDailySocialExports;
  const netCount = input.networkKey
    ? (netRow?.export_count ?? input.maxDailyExportsPerNetwork ?? 0)
    : undefined;
  return toResult('quota_exceeded', actorCount, netCount);
}

async function runAtomicCommit(
  db: D1Database,
  input: CommitDailyExportInput,
  maxNet: number,
): Promise<CommitDailyExportResult> {
  if (input.networkKey) {
    const args = [
      input.actorKey,
      input.utcDate,
      input.tokenHash,
      input.updatedAt,
      input.maxDailySocialExports,
      input.networkKey,
      maxNet,
    ];
    const { results } = await db
      .prepare(ATOMIC_DUAL_COMMIT_SQL)
      .bind(...args)
      .all<DualCommitRow>();
    const actorRow = results.find((r) => r.actor_key === input.actorKey);
    const networkRow = results.find((r) => r.actor_key === input.networkKey);
    if (results.length === 2 && actorRow && networkRow) {
      return toResult('committed', actorRow.export_count, networkRow.export_count);
    }
    return resolveFallback(db, input);
  }
  const updated = await db
    .prepare(ATOMIC_COMMIT_SQL)
    .bind(input.actorKey, input.utcDate, input.tokenHash, input.updatedAt, input.maxDailySocialExports)
    .first<QuotaCountRow>();
  return updated ? toResult('committed', updated.export_count) : resolveFallback(db, input);
}

// Adapter Drizzle + D1 hiện thực SocialExportQuotaRepositoryPort với cập nhật nguyên tử đơn/kép (BR-025, BR-056).
export function createDrizzleSocialExportQuotaRepository(
  dbBinding: D1Database,
): SocialExportQuotaRepositoryPort {
  const db = createDbClient(dbBinding);
  return {
    async findQuotaPolicyByPlan(plan: SubscriptionPlan): Promise<QuotaPolicyRecord | null> {
      const [match] = await db.select().from(quotaPolicies).where(eq(quotaPolicies.plan, plan)).limit(1);
      if (!match) return null;
      return {
        plan,
        maxDailySocialExports: match.maxDailySocialExports,
        maxCarouselSlides: match.maxCarouselSlides,
        maxDailyExportsPerNetwork: match.maxDailyExportsPerNetwork,
      };
    },

    async getDailyExportCount(actorKey: string, utcDate: string): Promise<number> {
      const [row] = await db
        .select({ exportCount: dailyExportQuotas.exportCount })
        .from(dailyExportQuotas)
        .where(and(eq(dailyExportQuotas.actorKey, actorKey), eq(dailyExportQuotas.utcDate, utcDate)))
        .limit(1);
      return row?.exportCount ?? 0;
    },

    async commitDailyExportAtomically(input: CommitDailyExportInput): Promise<CommitDailyExportResult> {
      const existing = await readRow(dbBinding, input.actorKey, input.utcDate);
      if (existing && existing.last_export_token_hash === input.tokenHash) {
        return resolveFallback(dbBinding, input, existing);
      }
      const maxNet = input.maxDailyExportsPerNetwork ?? 0;
      if (input.maxDailySocialExports <= 0 || (input.networkKey && maxNet <= 0)) {
        return toResult('quota_exceeded', existing?.export_count ?? 0);
      }
      return runAtomicCommit(dbBinding, input, maxNet);
    },
  };
}
