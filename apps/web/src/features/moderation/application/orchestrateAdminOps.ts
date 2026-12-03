import {
  EN_ADMIN_OPS_MESSAGES,
  EN_MODERATION_MESSAGES,
  type InterfaceLocale,
} from '@vibestage/contracts/i18n';
import { createWebTranslator, formatWebError } from '@web/shared/i18n/webI18n.js';
import {
  canRevokeReportHandle,
  canSuspendReportAccount,
  createQuotaPolicyDraft,
  formatPercentRatio,
  formatSignupSourcesSummary,
  isWeeklyFunnelEmpty,
  validateQuotaPolicyDraft,
  type AdminSectionTab,
  type QuotaNumericField,
  type QuotaPlan,
  type QuotaPolicyDraft,
} from '../domain/adminOpsViewPolicy.js';
import { validateResolutionNote } from '../domain/moderationQueuePolicy.js';
import { isAdminAuthDeniedError } from './orchestrateAdminModeration.js';
import type {
  AdminAuditLogView,
  AdminOpsApiPort,
  QuotaPolicyView,
  WeeklyMetricsView,
} from './ports/adminOpsPort.js';
import { ModerationApiError } from './ports/moderationPort.js';

export {
  canRevokeReportHandle,
  canSuspendReportAccount,
  createQuotaPolicyDraft,
  formatPercentRatio,
  formatSignupSourcesSummary,
  isWeeklyFunnelEmpty,
  validateQuotaPolicyDraft,
  type AdminSectionTab,
  type QuotaNumericField,
  type QuotaPlan,
  type QuotaPolicyDraft,
};

export type AsyncPanelState<T> =
  | { readonly status: 'idle' }
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'ready'; readonly data: T };

export interface PanelLoadResult<T> {
  readonly state: AsyncPanelState<T>;
  readonly forbiddenCode?: string;
}

export interface QuotaSaveOutcome {
  readonly ok: boolean;
  readonly updated?: QuotaPolicyView;
  readonly message: string;
  readonly forbiddenCode?: string;
}

export interface AdminTargetedActionOutcome {
  readonly ok: boolean;
  readonly message: string;
  readonly forbiddenCode?: string;
}

async function runPanelLoad<T>(
  loader: () => Promise<T>,
  fallbackMessage: string,
  locale: InterfaceLocale,
): Promise<PanelLoadResult<T>> {
  try {
    return { state: { status: 'ready', data: await loader() } };
  } catch (error: unknown) {
    if (isAdminAuthDeniedError(error)) {
      return { state: { status: 'idle' }, forbiddenCode: error.code };
    }
    const code = error instanceof ModerationApiError ? error.code : undefined;
    return { state: { status: 'error', message: formatWebError(code, fallbackMessage, locale) } };
  }
}

export function loadAdminQuotaPolicies(
  port: AdminOpsApiPort,
  locale: InterfaceLocale,
): Promise<PanelLoadResult<readonly QuotaPolicyView[]>> {
  const t = createWebTranslator(EN_ADMIN_OPS_MESSAGES, locale);
  return runPanelLoad(() => port.listQuotaPolicies(), t('quotaLoadErrorFallback'), locale);
}

export function loadAdminWeeklyMetrics(
  port: AdminOpsApiPort,
  locale: InterfaceLocale,
  weeks = 8,
): Promise<PanelLoadResult<WeeklyMetricsView>> {
  const t = createWebTranslator(EN_ADMIN_OPS_MESSAGES, locale);
  return runPanelLoad(() => port.getWeeklyMetrics(weeks), t('funnelLoadErrorFallback'), locale);
}

export function loadAdminAuditLogs(
  port: AdminOpsApiPort,
  locale: InterfaceLocale,
  limit = 50,
): Promise<PanelLoadResult<readonly AdminAuditLogView[]>> {
  const t = createWebTranslator(EN_ADMIN_OPS_MESSAGES, locale);
  return runPanelLoad(() => port.listAuditLogs(limit), t('auditLoadErrorFallback'), locale);
}

// Kiểm tra draft 5 ngưỡng quota và gửi PATCH cập nhật trực tiếp lên D1.
export async function saveAdminQuotaPolicy(
  plan: QuotaPlan,
  draft: QuotaPolicyDraft,
  original: QuotaPolicyView,
  port: AdminOpsApiPort,
  locale: InterfaceLocale,
): Promise<QuotaSaveOutcome> {
  const t = createWebTranslator(EN_ADMIN_OPS_MESSAGES, locale);
  const check = validateQuotaPolicyDraft(draft, original);
  if (!check.valid || !check.hasChanges) {
    return { ok: false, message: t('quotaValidationError') };
  }
  try {
    const updated = await port.updateQuotaPolicy(plan, check.patch);
    return { ok: true, updated, message: t('quotaSavedMessage') };
  } catch (error: unknown) {
    if (isAdminAuthDeniedError(error)) return { ok: false, forbiddenCode: error.code, message: '' };
    const code = error instanceof ModerationApiError ? error.code : undefined;
    return { ok: false, message: formatWebError(code, t('adminActionErrorFallback'), locale) };
  }
}

// Gửi lệnh khóa toàn bộ tài khoản chủ sở hữu báo cáo kèm lý do bắt buộc (TC-069).
export async function executeSuspendReportAccount(
  userId: string,
  reason: string,
  port: AdminOpsApiPort,
  locale: InterfaceLocale,
): Promise<AdminTargetedActionOutcome> {
  const tMod = createWebTranslator(EN_MODERATION_MESSAGES, locale);
  const tOps = createWebTranslator(EN_ADMIN_OPS_MESSAGES, locale);
  const validated = validateResolutionNote(reason);
  if (!validated.ok) return { ok: false, message: tMod('resolutionNoteRequired') };

  try {
    await port.suspendUserAccount(userId, validated.value);
    return { ok: true, message: tOps('suspendAccountSuccess') };
  } catch (error: unknown) {
    if (isAdminAuthDeniedError(error)) return { ok: false, forbiddenCode: error.code, message: '' };
    const code = error instanceof ModerationApiError ? error.code : undefined;
    return { ok: false, message: formatWebError(code, tOps('adminActionErrorFallback'), locale) };
  }
}

// Gửi lệnh thu hồi handle vi phạm thương hiệu và trả handle tạm mới gán cho hồ sơ (TC-072).
export async function executeRevokeReportHandle(
  profileId: string,
  reason: string,
  port: AdminOpsApiPort,
  locale: InterfaceLocale,
): Promise<AdminTargetedActionOutcome> {
  const tMod = createWebTranslator(EN_MODERATION_MESSAGES, locale);
  const tOps = createWebTranslator(EN_ADMIN_OPS_MESSAGES, locale);
  const validated = validateResolutionNote(reason);
  if (!validated.ok) return { ok: false, message: tMod('resolutionNoteRequired') };

  try {
    const res = await port.revokeStageHandle(profileId, validated.value);
    return { ok: true, message: tOps('revokeHandleSuccess', { handle: res.temporaryHandle }) };
  } catch (error: unknown) {
    if (isAdminAuthDeniedError(error)) return { ok: false, forbiddenCode: error.code, message: '' };
    const code = error instanceof ModerationApiError ? error.code : undefined;
    return { ok: false, message: formatWebError(code, tOps('adminActionErrorFallback'), locale) };
  }
}
