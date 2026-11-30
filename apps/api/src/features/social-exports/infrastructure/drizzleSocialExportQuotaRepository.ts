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

const ATOMIC_COMMIT_SQL = `
INSERT INTO daily_export_quotas (actor_key, utc_date, export_count, last_export_token_hash, updated_at)
VALUES (?1, ?2, 1, ?3, ?4)
ON CONFLICT(actor_key, utc_date) DO UPDATE SET
  export_count = daily_export_quotas.export_count + 1,
  last_export_token_hash = excluded.last_export_token_hash,
  updated_at = excluded.updated_at
WHERE daily_export_quotas.export_count < ?5
  AND (
    daily_export_quotas.last_export_token_hash IS NULL
    OR daily_export_quotas.last_export_token_hash != ?3
  )
RETURNING export_count, last_export_token_hash
`;

const SELECT_QUOTA_ROW_SQL = `
SELECT export_count, last_export_token_hash
FROM daily_export_quotas
WHERE actor_key = ?1 AND utc_date = ?2
LIMIT 1
`;

// Adapter Drizzle + D1 hiện thực SocialExportQuotaRepositoryPort với cập nhật nguyên tử chống tranh chấp (BR-025).
export function createDrizzleSocialExportQuotaRepository(
  dbBinding: D1Database,
): SocialExportQuotaRepositoryPort {
  const db = createDbClient(dbBinding);

  return {
    async findQuotaPolicyByPlan(plan: SubscriptionPlan): Promise<QuotaPolicyRecord | null> {
      const rows = await db.select().from(quotaPolicies).where(eq(quotaPolicies.plan, plan)).limit(1);
      const match = rows[0];
      if (!match) {
        return null;
      }
      return {
        plan,
        maxDailySocialExports: match.maxDailySocialExports,
        maxCarouselSlides: match.maxCarouselSlides,
        maxDailyExportsPerNetwork: match.maxDailyExportsPerNetwork,
      };
    },

    async getDailyExportCount(actorKey: string, utcDate: string): Promise<number> {
      const rows = await db
        .select({ exportCount: dailyExportQuotas.exportCount })
        .from(dailyExportQuotas)
        .where(and(eq(dailyExportQuotas.actorKey, actorKey), eq(dailyExportQuotas.utcDate, utcDate)))
        .limit(1);
      return rows[0]?.exportCount ?? 0;
    },

    async commitDailyExportAtomically(input: CommitDailyExportInput): Promise<CommitDailyExportResult> {
      if (input.maxDailySocialExports <= 0) {
        return { status: 'quota_exceeded', exportCount: 0 };
      }

      const updated = await dbBinding
        .prepare(ATOMIC_COMMIT_SQL)
        .bind(input.actorKey, input.utcDate, input.tokenHash, input.updatedAt, input.maxDailySocialExports)
        .first<QuotaCountRow>();

      if (updated) {
        return { status: 'committed', exportCount: updated.export_count };
      }

      const current = await dbBinding
        .prepare(SELECT_QUOTA_ROW_SQL)
        .bind(input.actorKey, input.utcDate)
        .first<QuotaCountRow>();

      if (current && current.last_export_token_hash === input.tokenHash) {
        return { status: 'idempotent_replay', exportCount: current.export_count };
      }
      return {
        status: 'quota_exceeded',
        exportCount: current?.export_count ?? input.maxDailySocialExports,
      };
    },
  };
}
