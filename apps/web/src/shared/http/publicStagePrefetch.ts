const PUBLIC_HANDLE_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$/;
const PREFETCH_TTL_MS = 3_000;
const STRICT_MODE_DEDUP_MS = 50;

export interface PrefetchedPublicStageResult {
  readonly ok: boolean;
  readonly status: number;
  readonly payload: unknown;
}

interface PrefetchEntry {
  readonly promise: Promise<PrefetchedPublicStageResult | null>;
  expiresAtMs: number;
  timerId: ReturnType<typeof setTimeout> | null;
}

const pendingRequests = new Map<string, PrefetchEntry>();

function evictEntry(handle: string, expected?: PrefetchEntry): void {
  const current = pendingRequests.get(handle);
  if (!current || (expected && current !== expected)) return;
  if (current.timerId !== null) clearTimeout(current.timerId);
  pendingRequests.delete(handle);
}

function scheduleEviction(handle: string, entry: PrefetchEntry, delayMs: number): void {
  if (entry.timerId !== null) clearTimeout(entry.timerId);
  entry.timerId = setTimeout(() => evictEntry(handle, entry), Math.max(0, delayMs));
}

// Bắt đầu tải sớm API hồ sơ công khai kèm TTL 3s (chống dữ liệu cũ) và dùng chung payload cho React StrictMode (TC-054, BR-041).
export function prefetchPublicStageResponse(rawHandle: string): void {
  const normalized = rawHandle.trim().toLowerCase();
  if (!PUBLIC_HANDLE_PATTERN.test(normalized) || typeof fetch !== 'function') return;

  const now = Date.now();
  const existing = pendingRequests.get(normalized);
  if (existing && now <= existing.expiresAtMs) return;
  if (existing) evictEntry(normalized, existing);

  const promise: Promise<PrefetchedPublicStageResult | null> = fetch(
    `/api/v1/stage-profiles/public/${encodeURIComponent(normalized)}`,
    { method: 'GET', credentials: 'omit' },
  )
    .then(async (response) => {
      let payload: unknown = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }
      return { ok: response.ok, status: response.status, payload };
    })
    .catch(() => null);

  const entry: PrefetchEntry = { promise, expiresAtMs: now + PREFETCH_TTL_MS, timerId: null };
  pendingRequests.set(normalized, entry);
  scheduleEviction(normalized, entry, PREFETCH_TTL_MS);
}

// Tiêu thụ bản tải sớm; giữ micro-TTL 50ms để lượt mount thứ 2 của StrictMode dùng chung 1 request rồi tự dọn cho lần Retry sau.
export function takePrefetchedPublicStage(
  normalizedHandle: string,
): Promise<PrefetchedPublicStageResult | null> | null {
  const entry = pendingRequests.get(normalizedHandle);
  if (!entry) return null;
  const now = Date.now();
  if (now > entry.expiresAtMs) {
    evictEntry(normalizedHandle, entry);
    return null;
  }
  const nextExpiry = Math.min(entry.expiresAtMs, now + STRICT_MODE_DEDUP_MS);
  entry.expiresAtMs = nextExpiry;
  scheduleEviction(normalizedHandle, entry, nextExpiry - now);
  return entry.promise;
}
