import { AppError, ERROR_CODE } from '@api/shared/errors/AppError.js';

export const ABUSE_REPORT_MAX_PER_MINUTE = 3;
const ABUSE_REPORT_RATE_WINDOW_SEC = 60;
const ABUSE_REPORT_SLA_MS = 24 * 60 * 60 * 1000;
const MAX_RESOLUTION_NOTE_LENGTH = 500;

type AbuseReportLifecycleStatus = 'open' | 'actioned_suspended' | 'dismissed';
type AbuseReportDecisionKind = 'suspend' | 'dismiss';

interface ResolveAbuseTransitionInput {
  readonly currentStatus: AbuseReportLifecycleStatus;
  readonly decision: AbuseReportDecisionKind;
  readonly resolutionNote: string;
}

interface ResolveAbuseTransitionResult {
  readonly nextStatus: 'actioned_suspended' | 'dismissed';
  readonly auditAction: 'abuse_report_suspend' | 'abuse_report_dismiss';
  readonly shouldSuspendTarget: boolean;
  readonly normalizedNote: string;
}

// Tính mốc đầu cửa sổ 60 giây (Unix epoch giây) dùng cho khóa rate_limit_buckets (BR-046).
export function computeAbuseRateWindowStartEpoch(nowMs: number): number {
  const windowMs = ABUSE_REPORT_RATE_WINDOW_SEC * 1000;
  return Math.floor(nowMs / windowMs) * ABUSE_REPORT_RATE_WINDOW_SEC;
}

// Chuẩn hóa mô tả chi tiết: bỏ khoảng trắng thừa, trả null nếu người báo cáo không nhập nội dung.
export function normalizeAbuseReportDetails(raw: string | undefined): string | null {
  const trimmed = raw?.trim() ?? '';
  return trimmed.length > 0 ? trimmed : null;
}

// Tính hạn chót xử lý SLA 24 giờ kể từ thời điểm tạo báo cáo (BR-047).
export function computeAbuseReportSlaDeadline(createdAtIso: string): string {
  const createdAtMs = Date.parse(createdAtIso);
  if (!Number.isFinite(createdAtMs)) {
    return createdAtIso;
  }
  return new Date(createdAtMs + ABUSE_REPORT_SLA_MS).toISOString();
}

// Kiểm tra quy tắc chuyển trạng thái xử lý báo cáo: chỉ cho phép từ open và bắt buộc có ghi chú xử lý (BR-047).
export function resolveAbuseReportTransition(
  input: ResolveAbuseTransitionInput,
): ResolveAbuseTransitionResult {
  if (input.currentStatus !== 'open') {
    throw new AppError(ERROR_CODE.ERR_BAD_REQUEST, 400, 'This abuse report has already been resolved.');
  }

  const normalizedNote = input.resolutionNote.trim();
  if (normalizedNote.length === 0 || normalizedNote.length > MAX_RESOLUTION_NOTE_LENGTH) {
    throw new AppError(ERROR_CODE.ERR_BAD_REQUEST, 400, 'A resolution note is required.');
  }

  if (input.decision === 'suspend') {
    return {
      nextStatus: 'actioned_suspended',
      auditAction: 'abuse_report_suspend',
      shouldSuspendTarget: true,
      normalizedNote,
    };
  }

  return {
    nextStatus: 'dismissed',
    auditAction: 'abuse_report_dismiss',
    shouldSuspendTarget: false,
    normalizedNote,
  };
}
