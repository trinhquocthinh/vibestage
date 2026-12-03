// Nghiệp vụ thuần phía client cho trang Hồ sơ Công khai S5 (/stages/:handle) — không import package ngoài.

const PUBLIC_HANDLE_RE = /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$/i;
const MAILTO_ADDR_RE = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;

export interface SafeBlockLink {
  readonly href: string;
  readonly label: string;
  readonly external: boolean;
}

function hasControlOrSpace(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f) return true;
  }
  return false;
}

function extractAlnumChars(word: string): string {
  return word.replace(/[^\p{L}\p{N}]+/gu, '');
}

// Tạo monogram 1-2 ký tự in hoa từ displayName (fallback handle/'VS') tránh tải ảnh đại diện bên thứ ba (BR-041).
export function buildInitialsMonogram(displayName: string, handle: string): string {
  const words = displayName
    .trim()
    .split(/\s+/)
    .map(extractAlnumChars)
    .filter((w) => w.length > 0);
  if (words.length >= 2) {
    const first = Array.from(words[0]!)[0] ?? '';
    const last = Array.from(words[words.length - 1]!)[0] ?? '';
    return `${first}${last}`.toUpperCase();
  }
  if (words.length === 1) {
    return Array.from(words[0]!).slice(0, 2).join('').toUpperCase();
  }
  const cleanHandle = extractAlnumChars(handle);
  if (cleanHandle.length > 0) {
    return Array.from(cleanHandle).slice(0, 2).join('').toUpperCase();
  }
  return 'VS';
}

// Phòng thủ chiều hiển thị (BR-045): chỉ cho phép liên kết https: và mailto:, rút gọn nhãn gọn gàng.
export function resolveSafeBlockLink(rawUrl: string | null): SafeBlockLink | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0 || trimmed.startsWith('//') || hasControlOrSpace(trimmed)) return null;

  const lower = trimmed.toLowerCase();
  if (lower.startsWith('mailto:')) {
    const addr = trimmed.slice('mailto:'.length).split('?', 1)[0] ?? '';
    if (!MAILTO_ADDR_RE.test(addr)) return null;
    return { href: trimmed, label: addr, external: false };
  }

  if (!lower.startsWith('https://')) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    if (!host.includes('.') || host === 'localhost' || host.endsWith('.localhost')) return null;
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    const rawLabel = `${host}${cleanPath}`;
    const label = rawLabel.length > 42 ? `${rawLabel.slice(0, 41)}…` : rawLabel;
    return { href: parsed.toString(), label, external: true };
  } catch {
    return null;
  }
}

// Xác thực sơ bộ handle công khai 3..30 ký tự ASCII trước khi gọi API công khai.
export function isValidPublicHandleFormat(handle: string): boolean {
  return PUBLIC_HANDLE_RE.test(handle.trim());
}

// Chỉ chấp nhận đường dẫn ảnh ScenePoster nội bộ /media/..., chặn domain ngoài và traversal (BR-041).
export function resolveSafePosterUrl(rawUrl: string | null): string | null {
  if (!rawUrl || !rawUrl.startsWith('/media/') || rawUrl.length <= 7) return null;
  if (rawUrl.includes('//') || rawUrl.includes('..') || rawUrl.includes('\\') || hasControlOrSpace(rawUrl)) {
    return null;
  }
  return rawUrl;
}

export interface SelectActiveStageBlockInput {
  readonly blockIds: readonly string[];
  readonly visibleRatios: Readonly<Record<string, number>>;
  readonly preferredBlockId: string | null;
  readonly prefersReducedMotion: boolean;
  readonly contextLostBlockIds?: ReadonlySet<string>;
}

const PREFERRED_VISIBILITY_MIN = 0.2;
const DEFAULT_VISIBILITY_MIN = 0.25;

// Chọn tối đa 1 khối được cấp slot WebGL duy nhất tại mỗi thời điểm (SPEC-008, BR-030, TC-024, TC-025).
export function selectActiveStageBlockId(input: SelectActiveStageBlockInput): string | null {
  if (input.prefersReducedMotion) return null;
  const lost = input.contextLostBlockIds;

  if (
    input.preferredBlockId &&
    input.blockIds.includes(input.preferredBlockId) &&
    !lost?.has(input.preferredBlockId) &&
    (input.visibleRatios[input.preferredBlockId] ?? 0) >= PREFERRED_VISIBILITY_MIN
  ) {
    return input.preferredBlockId;
  }

  let bestId: string | null = null;
  let bestRatio = 0;
  for (const id of input.blockIds) {
    if (lost?.has(id)) continue;
    const ratio = input.visibleRatios[id] ?? 0;
    if (ratio >= DEFAULT_VISIBILITY_MIN && ratio > bestRatio) {
      bestId = id;
      bestRatio = ratio;
    }
  }
  return bestId;
}
