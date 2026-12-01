import type { SubscriptionPlan } from '@vibestage/contracts';
import { eq } from 'drizzle-orm';
import { createDbClient } from '@api/shared/db/createDbClient.js';
import { quotaPolicies } from '@api/shared/db/schema/users.js';
import type { QuotaRepositoryPort } from '../application/ports/quotaRepositoryPort.js';
import { normalizeQuotaPolicy, type QuotaPolicySnapshot } from '../domain/quotaPolicy.js';

// Adapter Drizzle + D1 đọc trực tiếp bảng quota_policies để thay đổi vận hành có hiệu lực tức thì (BR-012).
export function createDrizzleQuotaRepository(dbBinding: D1Database): QuotaRepositoryPort {
  const db = createDbClient(dbBinding);
  return {
    async findByPlan(plan: SubscriptionPlan): Promise<QuotaPolicySnapshot | null> {
      const [match] = await db.select().from(quotaPolicies).where(eq(quotaPolicies.plan, plan)).limit(1);
      if (!match) {
        return null;
      }
      return normalizeQuotaPolicy({
        plan,
        maxDailySocialExports: match.maxDailySocialExports,
        maxActiveStageBlocks: match.maxActiveStageBlocks,
        maxCarouselSlides: match.maxCarouselSlides,
        maxUploadBytes: match.maxUploadBytes,
        maxDailyExportsPerNetwork: match.maxDailyExportsPerNetwork,
        updatedAt: match.updatedAt,
      });
    },
  };
}
