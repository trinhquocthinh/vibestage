import type { SubscriptionPlan } from '@vibestage/contracts';

export interface QuotaPolicyRecord {
  readonly plan: SubscriptionPlan;
  readonly maxDailySocialExports: number;
  readonly maxCarouselSlides: number;
  readonly maxDailyExportsPerNetwork: number;
}

export interface CommitDailyExportInput {
  readonly actorKey: string;
  readonly utcDate: string;
  readonly tokenHash: string;
  readonly maxDailySocialExports: number;
  readonly updatedAt: string;
}

export type CommitDailyExportResult =
  | { readonly status: 'committed'; readonly exportCount: number }
  | { readonly status: 'idempotent_replay'; readonly exportCount: number }
  | { readonly status: 'quota_exceeded'; readonly exportCount: number };

// Cổng trừu tượng đọc cấu hình QuotaPolicy và cập nhật hạn mức SocialExport nguyên tử theo ngày UTC (BR-012, BR-025).
export interface SocialExportQuotaRepositoryPort {
  findQuotaPolicyByPlan(plan: SubscriptionPlan): Promise<QuotaPolicyRecord | null>;
  getDailyExportCount(actorKey: string, utcDate: string): Promise<number>;
  commitDailyExportAtomically(input: CommitDailyExportInput): Promise<CommitDailyExportResult>;
}
