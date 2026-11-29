import { sql } from 'drizzle-orm';
import { createDbClient } from '@api/shared/db/createDbClient.js';
import type { HealthProbePort } from '../application/ports/healthProbePort.js';

export function createD1HealthProbe(db: D1Database): HealthProbePort {
  const orm = createDbClient(db);
  return {
    async pingMs(): Promise<number> {
      const started = performance.now();
      await orm.get(sql`SELECT 1`);
      return performance.now() - started;
    },
  };
}
