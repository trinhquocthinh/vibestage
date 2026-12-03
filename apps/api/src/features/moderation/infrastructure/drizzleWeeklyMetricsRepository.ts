import type { WeeklyMetricsRepositoryPort } from '../application/ports/adminOpsRepositoryPort.js';
import type { WeeklyFunnelEventRecord, WeeklyFunnelSignupRecord } from '../domain/adminOpsPolicy.js';

interface EventMetricRow {
  readonly name: string;
  readonly measurement_id: string;
  readonly elapsed_ms: number | null;
  readonly occurred_at: string;
}

interface SignupMetricRow {
  readonly signup_source: string | null;
  readonly created_at: string;
}

// Adapter D1 đọc sự kiện phễu sản phẩm & nguồn đăng ký để tổng hợp chỉ số tuần UTC (SPEC-017, SPEC-019).
export function createDrizzleWeeklyMetricsRepository(dbBinding: D1Database): WeeklyMetricsRepositoryPort {
  return {
    async listEventsSince(sinceIso: string): Promise<readonly WeeklyFunnelEventRecord[]> {
      const sinceUtcDate = sinceIso.slice(0, 10);
      const res = await dbBinding
        .prepare(
          `SELECT name, measurement_id, elapsed_ms, occurred_at
           FROM product_events
           WHERE utc_date >= ?1
             AND occurred_at >= ?2
             AND name IN ('preset_opened', 'social_export_committed', 'pro_intent_clicked')
           ORDER BY utc_date DESC, occurred_at DESC
           LIMIT 50000`,
        )
        .bind(sinceUtcDate, sinceIso)
        .all<EventMetricRow>();

      return res.results.map((row) => ({
        name: row.name,
        measurementId: row.measurement_id,
        elapsedMs: row.elapsed_ms,
        occurredAt: row.occurred_at,
      }));
    },

    async listSignupsSince(sinceIso: string): Promise<readonly WeeklyFunnelSignupRecord[]> {
      const res = await dbBinding
        .prepare(
          `SELECT signup_source, created_at
           FROM users
           WHERE created_at >= ?1
           ORDER BY created_at DESC
           LIMIT 50000`,
        )
        .bind(sinceIso)
        .all<SignupMetricRow>();

      return res.results.map((row) => ({
        signupSource: row.signup_source,
        createdAt: row.created_at,
      }));
    },
  };
}
