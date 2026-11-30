import { formatUtcQuotaDate } from '@api/features/social-exports/domain/computeGuestQuotaKey.js';
import { parseCookieValue } from '@api/shared/auth/hashSessionToken.js';
import { AppError, ERROR_CODE } from '@api/shared/errors/AppError.js';

const MEASUREMENT_COOKIE_NAME = 'vs_mid';
const MEASUREMENT_COOKIE_MAX_AGE_SEC = 86_400;
const MEASUREMENT_SUFFIX_BYTE_LENGTH = 12;
const MEASUREMENT_ID_PATTERN = /^(\d{4}-\d{2}-\d{2})_([0-9a-f]{24,64})$/u;

const PRESET_ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/u;
const REF_SLUG_PATTERN = /^[a-z0-9_-]{1,32}$/u;
const MAX_ELAPSED_MS = 86_400_000;
const MAX_PAST_SKEW_MS = 86_400_000;
const MAX_FUTURE_SKEW_MS = 300_000;

const ALLOWED_PRODUCT_EVENT_NAMES = [
  'preset_opened',
  'param_changed_first',
  'social_export_committed',
  'scene_saved',
  'signup_completed',
  'stage_published',
  'remix_clicked',
  'remix_completed',
  'pro_intent_clicked',
  'badge_clicked',
] as const;

type AllowedProductEventName = (typeof ALLOWED_PRODUCT_EVENT_NAMES)[number];

const ALLOWED_EVENT_NAME_SET: ReadonlySet<string> = new Set(ALLOWED_PRODUCT_EVENT_NAMES);

interface RawProductEventInput {
  readonly name: string;
  readonly occurredAtMs: number;
  readonly props?: Readonly<Record<string, unknown>> | undefined;
}

interface SanitizeProductEventBatchInput {
  readonly events: readonly RawProductEventInput[];
  readonly measurementId: string;
  readonly userId: string | null;
  readonly now: Date;
  readonly generateEventId?: (() => string) | undefined;
}

export interface SanitizedProductEvent {
  readonly id: string;
  readonly name: AllowedProductEventName;
  readonly measurementId: string;
  readonly userId: string | null;
  readonly presetId: string | null;
  readonly ref: string | null;
  readonly elapsedMs: number | null;
  readonly occurredAt: string;
  readonly utcDate: string;
}

interface ResolveDailyMeasurementIdInput {
  readonly cookieHeader: string | undefined;
  readonly utcDate: string;
  readonly environment: string;
  readonly generateRandomSuffix?: (() => string) | undefined;
}

interface ResolvedDailyMeasurementId {
  readonly measurementId: string;
  readonly setCookieHeader: string | null;
}

function isAllowedProductEventName(name: string): name is AllowedProductEventName {
  return ALLOWED_EVENT_NAME_SET.has(name);
}

function generateRandomMeasurementSuffix(): string {
  const bytes = new Uint8Array(MEASUREMENT_SUFFIX_BYTE_LENGTH);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function sanitizePresetId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return PRESET_ID_PATTERN.test(trimmed) ? trimmed : null;
}

function sanitizeRefSlug(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toLowerCase();
  return REF_SLUG_PATTERN.test(normalized) ? normalized : null;
}

function sanitizeElapsedMs(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) return null;
  const rounded = Math.round(raw);
  return rounded <= MAX_ELAPSED_MS ? rounded : null;
}

function clampOccurredAt(rawMs: number, nowMs: number): Date {
  const minMs = nowMs - MAX_PAST_SKEW_MS;
  const maxMs = nowMs + MAX_FUTURE_SKEW_MS;
  if (!Number.isFinite(rawMs)) return new Date(nowMs);
  const clamped = Math.min(Math.max(Math.trunc(rawMs), minMs), maxMs);
  return new Date(clamped);
}

// Phân giải định danh đo lường vs_mid xoay mỗi ngày UTC; không đặt HttpOnly để JS client đọc được ở E2-S4-T2.
export function resolveDailyMeasurementId(input: ResolveDailyMeasurementIdInput): ResolvedDailyMeasurementId {
  const existing = parseCookieValue(input.cookieHeader, MEASUREMENT_COOKIE_NAME);
  if (existing) {
    const match = MEASUREMENT_ID_PATTERN.exec(existing);
    if (match && match[1] === input.utcDate) {
      return { measurementId: existing, setCookieHeader: null };
    }
  }

  const suffix = input.generateRandomSuffix
    ? input.generateRandomSuffix()
    : generateRandomMeasurementSuffix();
  const measurementId = `${input.utcDate}_${suffix}`;
  const secureFlag = input.environment !== 'local' ? '; Secure' : '';
  const setCookieHeader = `${MEASUREMENT_COOKIE_NAME}=${measurementId}; Path=/; SameSite=Lax; Max-Age=${MEASUREMENT_COOKIE_MAX_AGE_SEC}${secureFlag}`;
  return { measurementId, setCookieHeader };
}

// Kiểm tra danh mục cố định (TC-064), lọc sạch chỉ 3 thuộc tính an toàn (BR-050), clamp thời gian và khử trùng pro_intent_clicked.
export function sanitizeProductEventBatch(
  input: SanitizeProductEventBatchInput,
): readonly SanitizedProductEvent[] {
  const nowMs = input.now.getTime();
  const sanitized: SanitizedProductEvent[] = [];
  let seenProIntentForUser = false;

  for (const event of input.events) {
    if (!isAllowedProductEventName(event.name)) {
      throw new AppError(
        ERROR_CODE.ERR_UNKNOWN_EVENT,
        422,
        'Batch contains an unrecognized product event name.',
      );
    }

    if (input.userId !== null && event.name === 'pro_intent_clicked') {
      if (seenProIntentForUser) {
        continue;
      }
      seenProIntentForUser = true;
    }

    const occurredDate = clampOccurredAt(event.occurredAtMs, nowMs);
    const props = event.props;
    sanitized.push({
      id: input.generateEventId ? input.generateEventId() : crypto.randomUUID(),
      name: event.name,
      measurementId: input.measurementId,
      userId: input.userId,
      presetId: sanitizePresetId(props?.presetId),
      ref: sanitizeRefSlug(props?.ref),
      elapsedMs: sanitizeElapsedMs(props?.elapsedMsSinceOpen),
      occurredAt: occurredDate.toISOString(),
      utcDate: formatUtcQuotaDate(occurredDate),
    });
  }

  return sanitized;
}
