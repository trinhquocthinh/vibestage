import { EN_MODERATION_MESSAGES, type InterfaceLocale } from '@vibestage/contracts/i18n';
import { createWebTranslator, formatWebError } from '@web/shared/i18n/webI18n.js';
import {
  evaluateSlaCountdown,
  formatSlaCountdownText,
  MAX_RESOLUTION_NOTE_LENGTH,
  validateResolutionNote,
  type SlaUrgency,
} from '../domain/moderationQueuePolicy.js';
import {
  ModerationApiError,
  type AdminAbuseReportView,
  type ModerationApiPort,
  type ModerationDecision,
  type ModerationReportStatus,
} from './ports/moderationPort.js';

export { MAX_RESOLUTION_NOTE_LENGTH };

export type AdminModerationViewState =
  | { readonly status: 'loading' }
  | { readonly status: 'forbidden'; readonly code: string }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'ready'; readonly items: readonly AdminAbuseReportView[] };

export interface ModerationResolutionOutcome {
  readonly ok: boolean;
  readonly message: string;
  readonly forbiddenCode?: string;
}

// Nhận diện lỗi xác thực/phân quyền Cloudflare Access 401/403 để chuyển màn hình 403 tối giản không lộ dữ liệu.
export function isAdminAuthDeniedError(error: unknown): error is ModerationApiError {
  if (!(error instanceof ModerationApiError)) return false;
  return (
    error.httpStatus === 401 ||
    error.httpStatus === 403 ||
    error.code === 'ERR_ACCESS_JWT_INVALID' ||
    error.code === 'ERR_FORBIDDEN_ADMIN_ONLY'
  );
}

// Tính nhãn & mức độ ưu tiên SLA 24h cho từng dòng hàng đợi ở tầng Application (tránh Presentation gọi trực tiếp Domain).
export function formatAdminReportSla(
  item: AdminAbuseReportView,
  nowMs: number,
  locale: InterfaceLocale,
): { readonly text: string; readonly urgency: SlaUrgency } {
  const t = createWebTranslator(EN_MODERATION_MESSAGES, locale);
  if (item.status !== 'open') {
    return { text: item.status.replace('_', ' '), urgency: 'normal' };
  }
  const sla = evaluateSlaCountdown(item.slaDeadlineAt, nowMs);
  const time = formatSlaCountdownText(sla);
  return {
    text: sla.urgency === 'overdue' ? t('slaOverdue', { time }) : t('slaRemaining', { time }),
    urgency: sla.urgency,
  };
}

// Tải danh sách báo cáo vi phạm theo bộ lọc trạng thái cho màn hình kiểm duyệt S9.
export async function loadAdminModerationQueue(
  status: ModerationReportStatus,
  port: ModerationApiPort,
  locale: InterfaceLocale,
): Promise<AdminModerationViewState> {
  const t = createWebTranslator(EN_MODERATION_MESSAGES, locale);
  try {
    return { status: 'ready', items: await port.listAdminReports(status) };
  } catch (error: unknown) {
    if (isAdminAuthDeniedError(error)) return { status: 'forbidden', code: error.code };
    const code = error instanceof ModerationApiError ? error.code : undefined;
    return { status: 'error', message: formatWebError(code, t('loadErrorFallback'), locale) };
  }
}

// Kiểm tra ghi chú và gửi quyết định suspend/dismiss lên API kiểm duyệt Admin.
export async function submitModerationResolution(
  input: {
    readonly reportId: string;
    readonly decision: ModerationDecision;
    readonly resolutionNote: string;
  },
  port: ModerationApiPort,
  locale: InterfaceLocale,
): Promise<ModerationResolutionOutcome> {
  const t = createWebTranslator(EN_MODERATION_MESSAGES, locale);
  const validated = validateResolutionNote(input.resolutionNote);
  if (!validated.ok) return { ok: false, message: t('resolutionNoteRequired') };

  try {
    await port.resolveAdminReport(input.reportId, {
      decision: input.decision,
      resolutionNote: validated.value,
    });
    return {
      ok: true,
      message: input.decision === 'suspend' ? t('actionSuccessSuspended') : t('actionSuccessDismissed'),
    };
  } catch (error: unknown) {
    if (isAdminAuthDeniedError(error)) return { ok: false, forbiddenCode: error.code, message: '' };
    const code = error instanceof ModerationApiError ? error.code : undefined;
    return { ok: false, message: formatWebError(code, t('actionErrorFallback'), locale) };
  }
}
