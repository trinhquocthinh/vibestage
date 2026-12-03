import type { DowngradeStageBlockCandidate, R2ObjectSummary } from '../../domain/cronRetentionPolicy.js';

export interface DowngradeUserInput {
  readonly userId: string;
  readonly blockIdsToArchive: readonly string[];
  readonly nowIso: string;
}

export interface DowngradeUserOutcome {
  readonly downgraded: boolean;
  readonly archivedScenes: number;
  readonly archivedBlocks: number;
}

export interface R2ListPageResult {
  readonly objects: readonly R2ObjectSummary[];
  readonly truncated: boolean;
  readonly cursor?: string;
}

// Port kho dữ liệu D1 dành riêng cho Cron Trigger dọn dẹp & hạ gói quá hạn 02:00 UTC (E5-S3-T1).
export interface StateCleanupRepositoryPort {
  deleteExpiredDailyExportQuotas(cutoffUtcDate: string): Promise<number>;
  deleteExpiredRateLimitBuckets(cutoffEpochSec: number): Promise<number>;
  deleteExpiredSessions(nowIso: string): Promise<number>;
  deleteExpiredProductEvents(cutoffUtcDate: string): Promise<number>;
  purgeAllWaitlistSignups(): Promise<number>;
  getFreeMaxActiveStageBlocks(): Promise<number>;
  listExpiredProUserIds(nowIso: string): Promise<readonly string[]>;
  listPublishedStageBlocksForUser(userId: string): Promise<readonly DowngradeStageBlockCandidate[]>;
  downgradeExpiredProUser(input: DowngradeUserInput): Promise<DowngradeUserOutcome>;
  listReferencedR2Keys(): Promise<ReadonlySet<string>>;
}

// Port lưu trữ R2 phân trang & xóa theo lô cho tác vụ dọn object mồ côi (TR-4, TC-057).
export interface OrphanR2StoragePort {
  listObjectsPage(cursor?: string): Promise<R2ListPageResult>;
  deleteObjects(keys: readonly string[]): Promise<void>;
}
