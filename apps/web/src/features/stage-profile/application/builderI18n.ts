import { EN_BUILDER_MESSAGES, EN_COMMON_MESSAGES, type InterfaceLocale } from '@vibestage/contracts/i18n';
import { createWebTranslator, formatWebError, resolveActiveWebLocale } from '@web/shared/i18n/webI18n.js';
import { mapStageProfileErrorToFields, type StageBuilderFieldErrors } from '../domain/stageBuilderState.js';

export const BUILDER_NAV_ITEMS = [
  ['/', 'navPresets'],
  ['/studio', 'navStudio'],
  ['/builder', 'navStageBuilder'],
  ['/settings', 'navSettings'],
] as const;

export const BUILDER_STEP_KEYS = ['emptyStep1', 'emptyStep2', 'emptyStep3'] as const;

export const BUILDER_PROFILE_STATUS_KEY = {
  published: 'statusPublished',
  draft: 'statusDraft',
  suspended: 'statusSuspended',
} as const;

// Bộ dịch riêng cho màn S4 StageProfile Builder (/builder) — tách biệt hoàn toàn khỏi S5 để bảo toàn ngân sách < 90 KB gzip (SPEC-016).
export function getBuilderI18n(locale?: InterfaceLocale) {
  const activeLocale = locale ?? resolveActiveWebLocale();
  return {
    locale: activeLocale,
    tb: createWebTranslator(EN_BUILDER_MESSAGES, activeLocale),
    tc: createWebTranslator(EN_COMMON_MESSAGES, activeLocale),
  };
}

export function formatPlanBlocksPill(plan: string, active: number, max: number, locale?: InterfaceLocale) {
  return getBuilderI18n(locale).tb('planBlocksPill', { plan: plan.toUpperCase(), active, max });
}

// Định dạng mã lỗi chuẩn ERR_* kèm thông điệp 04-sdd.md §4.1 theo locale hoạt động.
export function formatBuilderCodeError(code: string, fallback?: string, locale?: InterfaceLocale): string {
  const activeLocale = locale ?? resolveActiveWebLocale();
  const detail = formatWebError(code, fallback, activeLocale);
  const trimmedCode = code.trim();
  return trimmedCode.length > 0 ? `${trimmedCode} — ${detail}` : detail;
}

// Ánh xạ mã lỗi API sang đúng trường biểu mẫu (từ domain thuần) kèm chuỗi dịch chuẩn SPEC-016.
export function mapBuilderApiErrorToFields(
  code: string,
  fallbackMessage: string,
  locale?: InterfaceLocale,
): StageBuilderFieldErrors {
  const fieldShape = mapStageProfileErrorToFields(code, fallbackMessage);
  const translated = formatBuilderCodeError(code, fallbackMessage || 'Unable to save stage profile.', locale);
  return {
    ...(fieldShape.handle ? { handle: translated } : {}),
    ...(fieldShape.blocks ? { blocks: translated } : {}),
    ...(fieldShape.form ? { form: translated } : {}),
  };
}
