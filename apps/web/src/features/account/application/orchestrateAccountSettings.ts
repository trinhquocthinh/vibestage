import { EN_SETTINGS_MESSAGES, type InterfaceLocale } from '@vibestage/contracts/i18n';
import { createWebTranslator, formatWebError } from '@web/shared/i18n/webI18n.js';
import {
  computeInitials,
  isExactDeleteConfirmation,
  summarizeStageStats,
  type AccountStageStatsSummary,
} from '../domain/accountSettingsPolicy.js';
import {
  AccountSettingsApiError,
  type AccountSessionUserView,
  type AccountSettingsPort,
} from './ports/accountSettingsPort.js';

export { computeInitials, isExactDeleteConfirmation, type AccountStageStatsSummary };

export type AccountSettingsViewState =
  | { readonly status: 'loading' }
  | { readonly status: 'unauthenticated' }
  | { readonly status: 'error'; readonly message: string }
  | {
      readonly status: 'ready';
      readonly user: AccountSessionUserView;
      readonly stats: AccountStageStatsSummary;
      readonly proIntentRecorded: boolean;
    };

export interface SettingsActionOutcome {
  readonly ok: boolean;
  readonly message: string;
}

// Tải song song phiên đăng nhập & thống kê StageProfile thật cho màn S8 (/settings).
export async function loadAccountSettings(
  port: AccountSettingsPort,
  locale: InterfaceLocale,
): Promise<AccountSettingsViewState> {
  const t = createWebTranslator(EN_SETTINGS_MESSAGES, locale);
  try {
    const session = await port.getSession();
    if (!session.authenticated || !session.user) {
      return { status: 'unauthenticated' };
    }
    const stageOverview = await port.getMyStageOverview();
    return {
      status: 'ready',
      user: session.user,
      stats: summarizeStageStats(stageOverview),
      proIntentRecorded: session.proIntentRecorded,
    };
  } catch (error: unknown) {
    if (error instanceof AccountSettingsApiError && error.httpStatus === 401) {
      return { status: 'unauthenticated' };
    }
    const code = error instanceof AccountSettingsApiError ? error.code : undefined;
    return { status: 'error', message: formatWebError(code, t('loadErrorFallback'), locale) };
  }
}

// Ghi nhận sự kiện fake-door Pro (pro_intent_clicked) đúng 1 lần/tài khoản (F-28, US-024).
export async function recordProUpgradeIntent(
  alreadyRecorded: boolean,
  port: AccountSettingsPort,
  locale: InterfaceLocale,
): Promise<{ readonly ok: boolean; readonly recorded: boolean; readonly errorMessage?: string }> {
  if (alreadyRecorded) return { ok: true, recorded: true };
  const t = createWebTranslator(EN_SETTINGS_MESSAGES, locale);
  try {
    await port.recordProIntentClick();
    return { ok: true, recorded: true };
  } catch (error: unknown) {
    const code = error instanceof AccountSettingsApiError ? error.code : undefined;
    return {
      ok: false,
      recorded: false,
      errorMessage: formatWebError(code, t('proIntentErrorFallback'), locale),
    };
  }
}

// Tải bản xuất dữ liệu cá nhân JSON và kích hoạt trình duyệt lưu tệp vibestage-account-export.json (BR-043).
export async function executeAccountExport(
  port: AccountSettingsPort,
  locale: InterfaceLocale,
): Promise<SettingsActionOutcome> {
  const t = createWebTranslator(EN_SETTINGS_MESSAGES, locale);
  try {
    const rawJson = await port.downloadAccountExportJson();
    port.saveJsonFile(rawJson, t('exportFilename'));
    return { ok: true, message: t('exportSuccessMessage') };
  } catch (error: unknown) {
    const code = error instanceof AccountSettingsApiError ? error.code : undefined;
    return { ok: false, message: formatWebError(code, t('exportErrorFallback'), locale) };
  }
}

// Kiểm tra khớp chính xác "DELETE" và gọi DELETE /api/v1/accounts/me xóa cứng D1 + R2 (BR-044, TC-040).
export async function executeAccountDeletion(
  confirmationText: string,
  port: AccountSettingsPort,
  locale: InterfaceLocale,
): Promise<SettingsActionOutcome> {
  const t = createWebTranslator(EN_SETTINGS_MESSAGES, locale);
  if (!isExactDeleteConfirmation(confirmationText)) {
    return { ok: false, message: t('deleteMismatchError') };
  }
  try {
    await port.deleteAccount(confirmationText);
    return { ok: true, message: '' };
  } catch (error: unknown) {
    const code = error instanceof AccountSettingsApiError ? error.code : undefined;
    return { ok: false, message: formatWebError(code, t('deleteErrorFallback'), locale) };
  }
}
