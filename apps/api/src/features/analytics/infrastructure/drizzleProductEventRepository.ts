import type {
  ConsumeRateLimitInput,
  ProductEventRepositoryPort,
} from '../application/ports/productEventRepositoryPort.js';
import type { SanitizedProductEvent } from '../domain/productEventCatalog.js';

interface RateLimitRow {
  readonly hit_count: number;
}

const ATOMIC_CONSUME_RATE_LIMIT_SQL = `INSERT INTO rate_limit_buckets (bucket_key, window_start_epoch, hit_count)
VALUES (?1, ?2, 1)
ON CONFLICT(bucket_key, window_start_epoch) DO UPDATE SET
  hit_count = rate_limit_buckets.hit_count + 1
WHERE rate_limit_buckets.hit_count < ?3
RETURNING hit_count`;

const INSERT_PRODUCT_EVENT_SQL = `INSERT INTO product_events (
  id, name, measurement_id, user_id, preset_id, ref, elapsed_ms, occurred_at, utc_date
) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`;

const INSERT_DEDUP_PRO_INTENT_SQL = `INSERT INTO product_events (
  id, name, measurement_id, user_id, preset_id, ref, elapsed_ms, occurred_at, utc_date
)
SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9
WHERE NOT EXISTS (
  SELECT 1 FROM product_events WHERE user_id = ?4 AND name = 'pro_intent_clicked'
)`;

function buildInsertStatement(dbBinding: D1Database, event: SanitizedProductEvent): D1PreparedStatement {
  const sql =
    event.name === 'pro_intent_clicked' && event.userId !== null
      ? INSERT_DEDUP_PRO_INTENT_SQL
      : INSERT_PRODUCT_EVENT_SQL;

  return dbBinding
    .prepare(sql)
    .bind(
      event.id,
      event.name,
      event.measurementId,
      event.userId,
      event.presetId,
      event.ref,
      event.elapsedMs,
      event.occurredAt,
      event.utcDate,
    );
}

// Adapter D1 hiện thực ProductEventRepositoryPort với rate-limit nguyên tử và ghi lô khử trùng pro_intent_clicked.
export function createDrizzleProductEventRepository(dbBinding: D1Database): ProductEventRepositoryPort {
  return {
    async consumeEventRateLimit(input: ConsumeRateLimitInput): Promise<boolean> {
      if (input.maxHitsPerWindow <= 0) {
        return false;
      }
      const row = await dbBinding
        .prepare(ATOMIC_CONSUME_RATE_LIMIT_SQL)
        .bind(input.bucketKey, input.windowStartEpoch, input.maxHitsPerWindow)
        .first<RateLimitRow>();
      return row !== null;
    },

    async insertProductEventBatch(events: readonly SanitizedProductEvent[]): Promise<number> {
      if (events.length === 0) {
        return 0;
      }
      const statements = events.map((event) => buildInsertStatement(dbBinding, event));
      const results = await dbBinding.batch(statements);
      let accepted = 0;
      for (const result of results) {
        accepted += result.meta.changes ?? 0;
      }
      return accepted;
    },
  };
}
