// Định nghĩa ngôn ngữ giao diện hỗ trợ và bộ phân giải locale mặc định 'en' (SPEC-016, BR-048, TC-043).
export const SUPPORTED_LOCALES = {
  EN: 'en',
  VI: 'vi',
} as const;

export type InterfaceLocale = (typeof SUPPORTED_LOCALES)[keyof typeof SUPPORTED_LOCALES];

export const DEFAULT_INTERFACE_LOCALE = SUPPORTED_LOCALES.EN;

const MAX_LOCALE_TAG_LENGTH = 35;
const MAX_ACCEPT_LANGUAGE_LENGTH = 512;
const MAX_ACCEPT_LANGUAGE_ENTRIES = 16;
const LOCALE_TAG_PATTERN = /^[a-z]{2,3}(?:[-_][a-z0-9]{1,8})*$/i;
const RFC9110_QVALUE_PATTERN = /^(?:0(?:\.\d{1,3})?|1(?:\.0{1,3})?)$/;

export interface ResolveInterfaceLocaleInput {
  readonly queryLocale?: string | null | undefined;
  readonly preferredLocale?: string | null | undefined;
  readonly acceptLanguage?: string | null | undefined;
}

export interface ResolvedInterfaceLocale {
  readonly activeLocale: InterfaceLocale;
  readonly fallbackLocale: typeof DEFAULT_INTERFACE_LOCALE;
}

// Chuẩn hóa mã ngôn ngữ (vd: 'en-US' -> 'en', 'vi_VN' -> 'vi'); kiểm định dạng tag sạch trước khi tách subtag.
export function normalizeLocaleTag(raw: string | null | undefined): InterfaceLocale | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_LOCALE_TAG_LENGTH || !LOCALE_TAG_PATTERN.test(trimmed)) {
    return null;
  }
  const primary = (trimmed.toLowerCase().split(/[-_]/, 1)[0] ?? '').trim();
  if (primary === SUPPORTED_LOCALES.EN) return SUPPORTED_LOCALES.EN;
  if (primary === SUPPORTED_LOCALES.VI) return SUPPORTED_LOCALES.VI;
  return null;
}

function parseQualityFactor(params: readonly string[]): number | null {
  for (const part of params) {
    const trimmed = part.trim().toLowerCase();
    if (!trimmed.startsWith('q=')) continue;
    const rawQ = trimmed.slice(2);
    if (!RFC9110_QVALUE_PATTERN.test(rawQ)) return null;
    return Number(rawQ);
  }
  return 1;
}

// Phân tích header HTTP Accept-Language tôn trọng qvalue RFC 9110, bỏ qua q=0 và giới hạn trần 512 ký tự / 16 mục.
export function parseAcceptLanguage(header: string | null | undefined): InterfaceLocale | null {
  if (typeof header !== 'string') return null;
  const bounded = header.slice(0, MAX_ACCEPT_LANGUAGE_LENGTH).trim();
  if (bounded.length === 0) return null;

  let bestLocale: InterfaceLocale | null = null;
  let bestQuality = 0;

  const entries = bounded.split(',', MAX_ACCEPT_LANGUAGE_ENTRIES);
  for (const entry of entries) {
    const [rawTag, ...params] = entry.split(';');
    const locale = normalizeLocaleTag(rawTag);
    if (!locale) continue;
    const quality = parseQualityFactor(params);
    if (quality === null || quality <= 0) continue;
    if (quality > bestQuality) {
      bestQuality = quality;
      bestLocale = locale;
    }
  }

  return bestLocale;
}

// Phân giải ngôn ngữ hiển thị theo thứ tự ưu tiên: queryLocale > preferredLocale > acceptLanguage > 'en'.
export function resolveInterfaceLocale(input: ResolveInterfaceLocaleInput = {}): ResolvedInterfaceLocale {
  const activeLocale =
    normalizeLocaleTag(input.queryLocale) ??
    normalizeLocaleTag(input.preferredLocale) ??
    parseAcceptLanguage(input.acceptLanguage) ??
    DEFAULT_INTERFACE_LOCALE;

  return {
    activeLocale,
    fallbackLocale: DEFAULT_INTERFACE_LOCALE,
  };
}
