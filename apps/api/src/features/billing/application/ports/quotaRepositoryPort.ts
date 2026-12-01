import type { SubscriptionPlan } from '@vibestage/contracts';
import type { QuotaPolicySnapshot } from '../../domain/quotaPolicy.js';

// Cổng trừu tượng tra cứu động chính sách hạn mức mềm QuotaPolicy theo gói thành viên (BR-012).
export interface QuotaRepositoryPort {
  findByPlan(plan: SubscriptionPlan): Promise<QuotaPolicySnapshot | null>;
}
