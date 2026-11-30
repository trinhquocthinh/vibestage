// Quản lý phiên đo lường ẩn danh phía client: cookie vs_mid xoay lúc 00:00 UTC, ref đầu phiên (BR-050) và đồng hồ SC-2.

const MEASUREMENT_COOKIE_NAME = 'vs_mid';
const INITIAL_REF_STORAGE_KEY = 'vs_initial_ref';
const MEASUREMENT_MAX_AGE_SEC = 86_400;
const MEASUREMENT_SUFFIX_BYTES = 16;
const MEASUREMENT_ID_PATTERN = /^(\d{4}-\d{2}-\d{2})_([0-9a-f]{24,64})$/u;
const REF_SLUG_PATTERN = /^[a-z0-9_-]{1,32}$/u;

let lockedSessionRef: string | null = null;
const presetOpenedAtMs = new Map<string, number>();
const firstParamTrackedPresets = new Set<string>();

function formatUtcDate(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function readCookieValue(rawCookie: string, cookieName: string): string | null {
  if (!rawCookie) return null;
  for (const part of rawCookie.split(';')) {
    const sep = part.indexOf('=');
    if (sep <= 0) continue;
    if (part.slice(0, sep).trim() === cookieName) {
      return part.slice(sep + 1).trim() || null;
    }
  }
  return null;
}

function generateRandomHex32(): string {
  const bytes = new Uint8Array(MEASUREMENT_SUFFIX_BYTES);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function readStoredInitialRef(): string | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    return sanitizeRefSlug(sessionStorage.getItem(INITIAL_REF_STORAGE_KEY));
  } catch {
    return null;
  }
}

function writeStoredInitialRef(refSlug: string): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(INITIAL_REF_STORAGE_KEY, refSlug);
    }
  } catch {
    // Bỏ qua khi trình duyệt chặn sessionStorage (chế độ ẩn danh nghiêm ngặt).
  }
}

export function sanitizeRefSlug(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toLowerCase();
  return REF_SLUG_PATTERN.test(normalized) ? normalized : null;
}

// Đảm bảo cookie vs_mid=YYYY-MM-DD_<32hex> hợp lệ cho ngày UTC hiện tại; tự xoay khi vượt mốc 00:00 UTC.
export function ensureDailyMeasurementId(nowMs = Date.now()): string | null {
  if (typeof document === 'undefined') return null;
  const todayUtc = formatUtcDate(nowMs);
  const existing = readCookieValue(document.cookie ?? '', MEASUREMENT_COOKIE_NAME);
  if (existing) {
    const match = MEASUREMENT_ID_PATTERN.exec(existing);
    if (match && match[1] === todayUtc) {
      return existing;
    }
  }

  const nextId = `${todayUtc}_${generateRandomHex32()}`;
  const isHttps = typeof window !== 'undefined' && window.location?.protocol === 'https:';
  const secureFlag = isHttps ? '; Secure' : '';
  try {
    document.cookie = `${MEASUREMENT_COOKIE_NAME}=${nextId}; Path=/; SameSite=Lax; Max-Age=${MEASUREMENT_MAX_AGE_SEC}${secureFlag}`;
  } catch {
    // Không làm gián đoạn ứng dụng nếu môi trường không cho ghi cookie.
  }
  return nextId;
}

// Chốt tham số ?ref= hợp lệ đầu tiên của phiên (BR-050), giữ nguyên khi người dùng chuyển route.
export function captureSessionRef(search?: string): string | null {
  if (lockedSessionRef !== null) {
    return lockedSessionRef;
  }
  const fromStorage = readStoredInitialRef();
  if (fromStorage !== null) {
    lockedSessionRef = fromStorage;
    return fromStorage;
  }

  const rawSearch = search ?? (typeof window !== 'undefined' ? (window.location?.search ?? '') : '');
  if (!rawSearch) return null;
  const parsedRef = sanitizeRefSlug(new URLSearchParams(rawSearch).get('ref'));
  if (parsedRef === null) return null;

  lockedSessionRef = parsedRef;
  writeStoredInitialRef(parsedRef);
  return parsedRef;
}

export function markPresetOpened(presetId: string, nowMs = Date.now()): void {
  presetOpenedAtMs.set(presetId, nowMs);
  firstParamTrackedPresets.delete(presetId);
}

export function measureElapsedSinceOpen(presetId: string, nowMs = Date.now()): number | undefined {
  const openedAt = presetOpenedAtMs.get(presetId);
  if (openedAt === undefined) return undefined;
  return Math.max(0, Math.round(nowMs - openedAt));
}

export function consumeFirstParamElapsedMs(presetId: string, nowMs = Date.now()): number | null {
  if (firstParamTrackedPresets.has(presetId)) {
    return null;
  }
  firstParamTrackedPresets.add(presetId);
  return measureElapsedSinceOpen(presetId, nowMs) ?? 0;
}
