import {
  ERROR_CODE,
  type TrackProductEventsBodyDto,
  type TrackProductEventsResponseDto,
} from '@vibestage/contracts';
import {
  formatUtcQuotaDate,
  normalizeClientIp,
} from '@api/features/social-exports/domain/computeGuestQuotaKey.js';
import type { OptionalActor } from '@api/shared/auth/resolveOptionalActor.js';
import { AppError } from '@api/shared/errors/AppError.js';
import { hmacSha256Hex } from '@api/shared/utils/crypto/hmacSign.js';
import { resolveDailyMeasurementId, sanitizeProductEventBatch } from '../domain/productEventCatalog.js';
import type { ProductEventRepositoryPort } from './ports/productEventRepositoryPort.js';

const EVENTS_RATE_LIMIT_WINDOW_SEC = 60;
const EVENTS_RATE_LIMIT_MAX_HITS = 60;
const EVENTS_RATE_LIMIT_BUCKET_PREFIX = 'events';

interface TrackProductEventsInput {
  readonly actor: OptionalActor;
  readonly cookieHeader?: string | undefined;
  readonly cfConnectingIp: string | undefined;
  readonly environment: string;
  readonly quotaSecret: string;
  readonly body: TrackProductEventsBodyDto;
  readonly onSetMeasurementCookie?: ((setCookieHeader: string) => void) | undefined;
}

interface TrackProductEventsDeps {
  readonly eventRepository: ProductEventRepositoryPort;
  readonly now?: () => Date;
  readonly generateMeasurementSuffix?: () => string;
  readonly generateEventId?: () => string;
}

// Use case tiếp nhận lô sự kiện phễu ẩn danh: kiểm rate-limit trước, lọc BR-050, xoay vs_mid và ghi D1 (SPEC-017).
export async function trackProductEvents(
  input: TrackProductEventsInput,
  deps: TrackProductEventsDeps,
): Promise<TrackProductEventsResponseDto> {
  const now = deps.now ? deps.now() : new Date();
  const clientIp = normalizeClientIp(input.cfConnectingIp, input.environment);
  const windowStartEpoch =
    Math.floor(now.getTime() / (EVENTS_RATE_LIMIT_WINDOW_SEC * 1000)) * EVENTS_RATE_LIMIT_WINDOW_SEC;
  const bucketMac = await hmacSha256Hex(
    input.quotaSecret,
    `${EVENTS_RATE_LIMIT_BUCKET_PREFIX}:${clientIp}:${windowStartEpoch}`,
  );

  const allowed = await deps.eventRepository.consumeEventRateLimit({
    bucketKey: `${EVENTS_RATE_LIMIT_BUCKET_PREFIX}:${bucketMac}`,
    windowStartEpoch,
    maxHitsPerWindow: EVENTS_RATE_LIMIT_MAX_HITS,
  });

  if (!allowed) {
    throw new AppError(
      ERROR_CODE.ERR_RATE_LIMITED,
      429,
      'Too many analytics requests. Please try again later.',
    );
  }

  const utcDate = formatUtcQuotaDate(now);
  const { measurementId, setCookieHeader } = resolveDailyMeasurementId({
    cookieHeader: input.cookieHeader,
    utcDate,
    environment: input.environment,
    generateRandomSuffix: deps.generateMeasurementSuffix,
  });

  const sanitizedEvents = sanitizeProductEventBatch({
    events: input.body.events,
    measurementId,
    userId: input.actor.userId,
    now,
    generateEventId: deps.generateEventId,
  });

  const accepted = await deps.eventRepository.insertProductEventBatch(sanitizedEvents);

  if (setCookieHeader && input.onSetMeasurementCookie) {
    input.onSetMeasurementCookie(setCookieHeader);
  }

  return { accepted };
}
