import {
  createNamespaceTranslator,
  resolveInterfaceLocale,
  translateErrorCode,
  type InterfaceLocale,
  type InterpolationParams,
} from '@vibestage/contracts/i18n';

const DEFAULT_WEB_ERROR_FALLBACK = 'Something went wrong.';
const MAX_BROWSER_LANGUAGES = 16;

function readBrowserSearch(search?: string): string {
  if (typeof search === 'string') return search;
  try {
    if (typeof window !== 'undefined' && typeof window.location?.search === 'string') {
      return window.location.search;
    }
  } catch {
    return '';
  }
  return '';
}

function readBrowserLanguages(languages?: readonly string[]): readonly string[] {
  if (languages !== undefined) return languages;
  try {
    if (typeof navigator === 'undefined') return [];
    if (Array.isArray(navigator.languages) && navigator.languages.length > 0) {
      return navigator.languages;
    }
    if (typeof navigator.language === 'string' && navigator.language.trim().length > 0) {
      return [navigator.language];
    }
  } catch {
    return [];
  }
  return [];
}

// Phân giải ngôn ngữ giao diện trình duyệt theo thứ tự ?lang= -> navigator.languages -> 'en', an toàn cả khi SSR (SPEC-016, BR-048, TC-043).
export function resolveActiveWebLocale(search?: string, languages?: readonly string[]): InterfaceLocale {
  const rawSearch = readBrowserSearch(search);
  const queryLocale = rawSearch ? new URLSearchParams(rawSearch).get('lang') : null;
  const browserLanguages = readBrowserLanguages(languages).slice(0, MAX_BROWSER_LANGUAGES);
  const acceptLanguage = browserLanguages.length > 0 ? browserLanguages.join(',') : null;
  return resolveInterfaceLocale({ queryLocale, acceptLanguage }).activeLocale;
}

// Tạo hàm dịch t(key, params) gọn nhẹ theo namespace trên web, tự động lùi về tiếng Anh chuẩn (SPEC-016, TC-044).
export function createWebTranslator<T extends Readonly<Record<string, string>>>(
  enMessages: T,
  locale?: InterfaceLocale,
): <K extends keyof T & string>(key: K, params?: InterpolationParams) => string {
  return createNamespaceTranslator(enMessages, { locale });
}

// Định dạng mã lỗi ERR_* sang thông điệp thân thiện theo locale; tự lùi về fallback khi mã lỗi khuyết hoặc chưa đăng ký (SPEC-016).
export function formatWebError(
  code: string | null | undefined,
  fallback?: string,
  locale?: InterfaceLocale,
): string {
  const safeFallback =
    typeof fallback === 'string' && fallback.trim().length > 0 ? fallback.trim() : DEFAULT_WEB_ERROR_FALLBACK;
  const normalizedCode = typeof code === 'string' ? code.trim() : '';
  if (normalizedCode.length === 0) return safeFallback;
  return translateErrorCode(normalizedCode, { locale, fallbackMessage: safeFallback });
}
