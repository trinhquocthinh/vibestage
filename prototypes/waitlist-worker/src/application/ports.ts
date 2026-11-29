import type { ProductEventName } from '../domain/waitlistPolicy.ts';

export interface WaitlistSignupRecord {
  readonly email: string;
  readonly consentedAt: string;
  readonly ref: string | null;
}

export interface WaitlistRepositoryPort {
  insertIdempotent(record: WaitlistSignupRecord): Promise<void>;
  deleteByEmail(email: string): Promise<boolean>;
}

export interface RateLimitPort {
  consumeHit(bucketKey: string, windowStartEpoch: number, limit: number): Promise<boolean>;
}

export interface ProductEventRecord {
  readonly id: string;
  readonly name: ProductEventName;
  readonly measurementId: string;
  readonly presetId: string | null;
  readonly ref: string | null;
  readonly elapsedMs: number | null;
  readonly occurredAt: string;
  readonly utcDate: string;
}

export interface ProductEventPort {
  insertBatch(records: readonly ProductEventRecord[]): Promise<void>;
}
