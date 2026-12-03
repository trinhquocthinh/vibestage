import type { ErrorCode } from '../enums/errorCode.js';
import { EN_ERROR_MESSAGES } from './en/errors.js';
import { DEFAULT_INTERFACE_LOCALE, type InterfaceLocale } from './resolveLocale.js';

export type InterpolationParams = Readonly<Record<string, string | number>>;

export interface NamespaceTranslatorOptions<T extends Readonly<Record<string, string>>> {
  readonly locale?: InterfaceLocale | undefined;
  readonly localeMessages?: Partial<Readonly<Record<keyof T, string>>> | undefined;
}

export interface ErrorTranslatorOptions {
  readonly locale?: InterfaceLocale | undefined;
  readonly localeOverrides?: Partial<Readonly<Record<ErrorCode, string>>> | undefined;
  readonly fallbackMessage?: string | undefined;
}

const PLACEHOLDER_PATTERN = /\{([A-Za-z0-9_]+)\}/g;
const FORBIDDEN_INTERPOLATION_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MISSING_KEY_SAFE_FALLBACK = 'Unavailable';

// Thay thế {key} an toàn bằng hasOwnProperty, chặn khóa prototype và bỏ qua giá trị NaN/undefined.
export function interpolateMessage(template: string, params?: InterpolationParams): string {
  if (!params) return template;
  return template.replace(PLACEHOLDER_PATTERN, (fullMatch, key: string) => {
    if (FORBIDDEN_INTERPOLATION_KEYS.has(key) || !Object.prototype.hasOwnProperty.call(params, key)) {
      return fullMatch;
    }
    const val = params[key];
    if (typeof val === 'string') return val;
    if (typeof val === 'number' && Number.isFinite(val)) return String(val);
    return fullMatch;
  });
}

// Tạo hàm dịch t(key, params) theo từng namespace gọn nhẹ (tree-shakeable), tự động lùi về 'en' khi khuyết khóa (TC-044).
export function createNamespaceTranslator<T extends Readonly<Record<string, string>>>(
  enMessages: T,
  options: NamespaceTranslatorOptions<T> = {},
): <K extends keyof T & string>(key: K, params?: InterpolationParams) => string {
  const activeLocale = options.locale ?? DEFAULT_INTERFACE_LOCALE;
  const overrides = options.localeMessages;

  return <K extends keyof T & string>(key: K, params?: InterpolationParams): string => {
    if (
      activeLocale !== DEFAULT_INTERFACE_LOCALE &&
      overrides &&
      Object.prototype.hasOwnProperty.call(overrides, key)
    ) {
      const candidate = overrides[key];
      if (typeof candidate === 'string' && candidate.trim().length > 0) {
        return interpolateMessage(candidate, params);
      }
    }
    if (Object.prototype.hasOwnProperty.call(enMessages, key)) {
      const baseTemplate = enMessages[key];
      if (typeof baseTemplate === 'string' && baseTemplate.trim().length > 0) {
        return interpolateMessage(baseTemplate, params);
      }
    }
    return MISSING_KEY_SAFE_FALLBACK;
  };
}

// Dịch mã lỗi chuẩn ERR_* sang chuỗi thân thiện với fallback tự động về Tiếng Anh chuẩn (SPEC-016, TC-044).
export function translateErrorCode(code: string, options: ErrorTranslatorOptions = {}): string {
  const activeLocale = options.locale ?? DEFAULT_INTERFACE_LOCALE;
  if (!Object.prototype.hasOwnProperty.call(EN_ERROR_MESSAGES, code)) {
    return options.fallbackMessage ?? EN_ERROR_MESSAGES.ERR_INTERNAL;
  }

  const errorCode = code as ErrorCode;
  if (
    activeLocale !== DEFAULT_INTERFACE_LOCALE &&
    options.localeOverrides &&
    Object.prototype.hasOwnProperty.call(options.localeOverrides, errorCode)
  ) {
    const candidate = options.localeOverrides[errorCode];
    if (typeof candidate === 'string' && candidate.trim().length > 0) {
      return candidate;
    }
  }
  return EN_ERROR_MESSAGES[errorCode];
}
