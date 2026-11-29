import {
  DomainError,
  assertProductEventName,
  sanitizeRefTag,
} from '../domain/waitlistPolicy.ts';
import type { ProductEventPort, ProductEventRecord, RateLimitPort } from './ports.ts';

interface RawEventInput {
  readonly name?: unknown;
  readonly occurredAtMs?: unknown;
  readonly props?: {
    readonly presetId?: unknown;
    readonly ref?: unknown;
    readonly elapsedMsSinceOpen?: unknown;
  };
}

export async function recordEvents(
  body: { readonly measurementId?: unknown; readonly events?: unknown },
  rateLimitKey: string,
  deps: { readonly eventRepo: ProductEventPort; readonly rateLimiter: RateLimitPort },
): Promise<{ readonly accepted: number }> {
  if (!Array.isArray(body.events) || body.events.length === 0 || body.events.length > 20) {
    throw new DomainError('ERR_BAD_REQUEST', 400, 'Events batch must contain 1 to 20 items.');
  }

  const measurementId =
    typeof body.measurementId === 'string' && body.measurementId.trim().length >= 8
      ? body.measurementId.trim().slice(0, 64)
      : crypto.randomUUID();

  const windowStart = Math.floor(Date.now() / 60000) * 60;
  const allowed = await deps.rateLimiter.consumeHit(rateLimitKey, windowStart, 60);
  if (!allowed) {
    throw new DomainError('ERR_RATE_LIMITED', 429, 'Too many analytics requests.');
  }

  const records: ProductEventRecord[] = body.events.map((raw) => toEventRecord(raw as RawEventInput, measurementId));
  await deps.eventRepo.insertBatch(records);
  return { accepted: records.length };
}

function toEventRecord(raw: RawEventInput, measurementId: string): ProductEventRecord {
  const name = assertProductEventName(raw?.name);
  const tsMs =
    typeof raw?.occurredAtMs === 'number' && Number.isFinite(raw.occurredAtMs)
      ? raw.occurredAtMs
      : Date.now();
  const occurredAt = new Date(tsMs).toISOString();
  const presetId =
    typeof raw?.props?.presetId === 'string' ? raw.props.presetId.trim().slice(0, 48) || null : null;
  const elapsedMs =
    typeof raw?.props?.elapsedMsSinceOpen === 'number' && Number.isFinite(raw.props.elapsedMsSinceOpen)
      ? Math.max(0, Math.round(raw.props.elapsedMsSinceOpen))
      : null;

  return {
    id: crypto.randomUUID(),
    name,
    measurementId,
    presetId,
    ref: sanitizeRefTag(raw?.props?.ref),
    elapsedMs,
    occurredAt,
    utcDate: occurredAt.slice(0, 10),
  };
}
