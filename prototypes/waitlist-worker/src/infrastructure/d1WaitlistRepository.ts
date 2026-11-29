import type { D1Database } from '@cloudflare/workers-types';
import type {
  ProductEventPort,
  ProductEventRecord,
  RateLimitPort,
  WaitlistRepositoryPort,
  WaitlistSignupRecord,
} from '../application/ports.ts';

export function createD1WaitlistRepository(db: D1Database): WaitlistRepositoryPort {
  return {
    async insertIdempotent(record: WaitlistSignupRecord): Promise<void> {
      await db
        .prepare(
          'INSERT INTO waitlist_signups (email, consented_at, ref, invited_at) VALUES (?, ?, ?, NULL) ON CONFLICT(email) DO NOTHING',
        )
        .bind(record.email, record.consentedAt, record.ref)
        .run();
    },

    async deleteByEmail(email: string): Promise<boolean> {
      const result = await db
        .prepare('DELETE FROM waitlist_signups WHERE email = ?')
        .bind(email)
        .run();
      return (result.meta?.changes ?? 0) > 0;
    },
  };
}

export function createD1RateLimiter(db: D1Database): RateLimitPort {
  return {
    async consumeHit(bucketKey: string, windowStartEpoch: number, limit: number): Promise<boolean> {
      await db
        .prepare(
          'INSERT INTO rate_limit_buckets (bucket_key, window_start_epoch, hit_count) VALUES (?, ?, 1) ON CONFLICT(bucket_key, window_start_epoch) DO UPDATE SET hit_count = hit_count + 1',
        )
        .bind(bucketKey, windowStartEpoch)
        .run();

      const row = await db
        .prepare('SELECT hit_count FROM rate_limit_buckets WHERE bucket_key = ? AND window_start_epoch = ?')
        .bind(bucketKey, windowStartEpoch)
        .first<{ hit_count: number }>();

      return (row?.hit_count ?? 1) <= limit;
    },
  };
}

export function createD1EventRepository(db: D1Database): ProductEventPort {
  return {
    async insertBatch(records: readonly ProductEventRecord[]): Promise<void> {
      if (records.length === 0) return;
      const stmt = db.prepare(
        'INSERT INTO product_events (id, name, measurement_id, user_id, preset_id, ref, elapsed_ms, occurred_at, utc_date) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?)',
      );
      await db.batch(
        records.map((r) =>
          stmt.bind(r.id, r.name, r.measurementId, r.presetId, r.ref, r.elapsedMs, r.occurredAt, r.utcDate),
        ),
      );
    },
  };
}
