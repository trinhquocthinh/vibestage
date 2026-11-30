import {
  MAX_PRODUCT_EVENT_BATCH_SIZE,
  PRODUCT_EVENT_NAME,
  type ProductEventName,
  type ProductEventPropsInputDto,
  type TrackProductEventItemInputDto,
} from '@vibestage/contracts';
import {
  captureSessionRef,
  consumeFirstParamElapsedMs,
  ensureDailyMeasurementId,
  markPresetOpened,
  measureElapsedSinceOpen,
  sanitizeRefSlug,
} from './measurementSession.js';

const EVENTS_ENDPOINT_PATH = '/api/v1/events';
const MAX_QUEUE_SIZE = 100;
const PASSIVE_FLUSH_DELAY_MS = 250;
const PRESET_ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/u;
const MAX_ELAPSED_MS = 86_400_000;

// Các sự kiện chuyển đổi được đẩy ngay thay vì đợi gom 250ms để hạn chế mất dữ liệu khi rời trang.
const IMMEDIATE_FLUSH_EVENTS: ReadonlySet<ProductEventName> = new Set([
  PRODUCT_EVENT_NAME.SOCIAL_EXPORT_COMMITTED,
  PRODUCT_EVENT_NAME.SCENE_SAVED,
  PRODUCT_EVENT_NAME.SIGNUP_COMPLETED,
  PRODUCT_EVENT_NAME.STAGE_PUBLISHED,
  PRODUCT_EVENT_NAME.REMIX_CLICKED,
  PRODUCT_EVENT_NAME.REMIX_COMPLETED,
  PRODUCT_EVENT_NAME.PRO_INTENT_CLICKED,
  PRODUCT_EVENT_NAME.BADGE_CLICKED,
]);

const eventQueue: TrackProductEventItemInputDto[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let visibilityBound = false;

function sanitizePresetId(raw: string | undefined): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return PRESET_ID_PATTERN.test(trimmed) ? trimmed : undefined;
}

function sanitizeElapsedMs(raw: number | undefined): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) return undefined;
  const rounded = Math.round(raw);
  return rounded <= MAX_ELAPSED_MS ? rounded : undefined;
}

function sanitizeEventProps(rawProps?: ProductEventPropsInputDto): ProductEventPropsInputDto | undefined {
  const presetId = sanitizePresetId(rawProps?.presetId);
  const ref =
    rawProps?.ref !== undefined
      ? (sanitizeRefSlug(rawProps.ref) ?? undefined)
      : (captureSessionRef() ?? undefined);
  const elapsedMsSinceOpen = sanitizeElapsedMs(rawProps?.elapsedMsSinceOpen);

  if (presetId === undefined && ref === undefined && elapsedMsSinceOpen === undefined) {
    return undefined;
  }
  return {
    ...(presetId !== undefined ? { presetId } : {}),
    ...(ref !== undefined ? { ref } : {}),
    ...(elapsedMsSinceOpen !== undefined ? { elapsedMsSinceOpen } : {}),
  };
}

function dispatchBatch(batch: readonly TrackProductEventItemInputDto[]): void {
  if (batch.length === 0 || typeof fetch !== 'function') return;
  try {
    const body = JSON.stringify({ events: batch });
    void Promise.resolve(
      fetch(EVENTS_ENDPOINT_PATH, {
        method: 'POST',
        credentials: 'include',
        keepalive: true,
        headers: { 'content-type': 'application/json' },
        body,
      }),
    ).catch(() => undefined);
  } catch {
    // Tuyệt đối không ném lỗi ra luồng chính khi gửi telemetry thất bại.
  }
}

function flushQueue(): void {
  if (flushTimer !== null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  while (eventQueue.length > 0) {
    const batch = eventQueue.splice(0, MAX_PRODUCT_EVENT_BATCH_SIZE);
    dispatchBatch(batch);
  }
}

function schedulePassiveFlush(): void {
  if (flushTimer !== null) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushQueue();
  }, PASSIVE_FLUSH_DELAY_MS);
}

function bindVisibilityFlush(): void {
  if (visibilityBound || typeof document === 'undefined' || typeof document.addEventListener !== 'function') {
    return;
  }
  visibilityBound = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushQueue();
    }
  });
}

function enqueueEvent(
  name: ProductEventName,
  rawProps: ProductEventPropsInputDto | undefined,
  nowMs: number,
): void {
  if (typeof window === 'undefined') return;
  bindVisibilityFlush();
  ensureDailyMeasurementId(nowMs);
  const props = sanitizeEventProps(rawProps);
  if (eventQueue.length >= MAX_QUEUE_SIZE) {
    eventQueue.shift();
  }
  eventQueue.push(props ? { name, occurredAtMs: nowMs, props } : { name, occurredAtMs: nowMs });

  if (eventQueue.length >= MAX_PRODUCT_EVENT_BATCH_SIZE || IMMEDIATE_FLUSH_EVENTS.has(name)) {
    flushQueue();
    return;
  }
  schedulePassiveFlush();
}

export function captureInitialReferral(): string | null {
  return captureSessionRef();
}

export function trackEvent(name: ProductEventName, props?: ProductEventPropsInputDto): void {
  const nowMs = Date.now();
  if (name === PRODUCT_EVENT_NAME.SCENE_SAVED && props?.presetId && props.elapsedMsSinceOpen === undefined) {
    const elapsedMsSinceOpen = measureElapsedSinceOpen(props.presetId, nowMs);
    enqueueEvent(name, elapsedMsSinceOpen !== undefined ? { ...props, elapsedMsSinceOpen } : props, nowMs);
    return;
  }
  enqueueEvent(name, props, nowMs);
}

export function trackPresetOpened(presetId: string): void {
  const nowMs = Date.now();
  markPresetOpened(presetId, nowMs);
  enqueueEvent(PRODUCT_EVENT_NAME.PRESET_OPENED, { presetId }, nowMs);
}

export function trackFirstParamChanged(presetId: string): void {
  const nowMs = Date.now();
  const elapsedMsSinceOpen = consumeFirstParamElapsedMs(presetId, nowMs);
  if (elapsedMsSinceOpen === null) return;
  enqueueEvent(PRODUCT_EVENT_NAME.PARAM_CHANGED_FIRST, { presetId, elapsedMsSinceOpen }, nowMs);
}

export function trackSocialExportCommitted(presetId: string): void {
  const nowMs = Date.now();
  const elapsedMsSinceOpen = measureElapsedSinceOpen(presetId, nowMs);
  enqueueEvent(
    PRODUCT_EVENT_NAME.SOCIAL_EXPORT_COMMITTED,
    {
      presetId,
      ...(elapsedMsSinceOpen !== undefined ? { elapsedMsSinceOpen } : {}),
    },
    nowMs,
  );
}
