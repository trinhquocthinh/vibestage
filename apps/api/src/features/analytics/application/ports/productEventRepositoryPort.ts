import type { SanitizedProductEvent } from '../../domain/productEventCatalog.js';

export interface ConsumeRateLimitInput {
  readonly bucketKey: string;
  readonly windowStartEpoch: number;
  readonly maxHitsPerWindow: number;
}

// Cổng lưu trữ sự kiện phễu ẩn danh và bộ đếm giới hạn tần suất (SPEC-017, BR-050).
export interface ProductEventRepositoryPort {
  consumeEventRateLimit(input: ConsumeRateLimitInput): Promise<boolean>;
  insertProductEventBatch(events: readonly SanitizedProductEvent[]): Promise<number>;
}
