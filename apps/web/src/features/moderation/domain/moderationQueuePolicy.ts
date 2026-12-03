export const MAX_ABUSE_DETAILS_LENGTH = 500;
export const MAX_RESOLUTION_NOTE_LENGTH = 500;

const URGENT_THRESHOLD_MIN = 4 * 60;
const WARNING_THRESHOLD_MIN = 12 * 60;

export type SlaUrgency = 'overdue' | 'urgent' | 'warning' | 'normal';

export interface SlaCountdown {
  readonly urgency: SlaUrgency;
  readonly remainingMs: number;
  readonly hours: number;
  readonly minutes: number;
}

type ValidationResult<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly reason: 'empty' | 'too_long' };

// Tính thời gian còn lại (hoặc quá hạn) so với hạn chót SLA 24 giờ và phân mức độ ưu tiên (BR-047).
export function evaluateSlaCountdown(slaDeadlineAtIso: string, nowMs: number): SlaCountdown {
  const deadlineMs = Date.parse(slaDeadlineAtIso);
  if (!Number.isFinite(deadlineMs)) {
    return { urgency: 'normal', remainingMs: 0, hours: 0, minutes: 0 };
  }

  const remainingMs = deadlineMs - nowMs;
  if (remainingMs <= 0) {
    const elapsedMinutes = Math.floor(Math.abs(remainingMs) / 60_000);
    return {
      urgency: 'overdue',
      remainingMs,
      hours: Math.floor(elapsedMinutes / 60),
      minutes: elapsedMinutes % 60,
    };
  }

  const totalMinutes = Math.ceil(remainingMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const urgency: SlaUrgency =
    totalMinutes < URGENT_THRESHOLD_MIN
      ? 'urgent'
      : totalMinutes < WARNING_THRESHOLD_MIN
        ? 'warning'
        : 'normal';

  return { urgency, remainingMs, hours, minutes };
}

// Định dạng chuỗi đếm giờ cố định 2 chữ số (tabular-nums) để các hàng bảng SLA thẳng hàng tuyệt đối.
export function formatSlaCountdownText(countdown: SlaCountdown): string {
  const hh = String(countdown.hours).padStart(2, '0');
  const mm = String(countdown.minutes).padStart(2, '0');
  return `${hh}h ${mm}m`;
}

// Xác thực ghi chú xử lý bắt buộc 1..500 ký tự trước khi gửi quyết định suspend/dismiss (SPEC-013, SPEC-019).
export function validateResolutionNote(raw: string): ValidationResult<string> {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return { ok: false, reason: 'empty' };
  if (trimmed.length > MAX_RESOLUTION_NOTE_LENGTH) return { ok: false, reason: 'too_long' };
  return { ok: true, value: trimmed };
}

// Xác thực mô tả chi tiết tùy chọn (<= 500 ký tự) trong hộp thoại Report trên S5 (BR-046).
export function validateReportDetails(raw: string): ValidationResult<string | undefined> {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return { ok: true, value: undefined };
  if (trimmed.length > MAX_ABUSE_DETAILS_LENGTH) return { ok: false, reason: 'too_long' };
  return { ok: true, value: trimmed };
}
