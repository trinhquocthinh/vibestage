import {
  ModerationApiError,
  type AbuseReportView,
  type AdminAbuseReportView,
  type ModerationApiPort,
  type ModerationDecision,
  type ModerationReason,
  type ModerationReportStatus,
  type ModerationTargetType,
} from '../application/ports/moderationPort.js';

const TARGET_TYPES = new Set<string>(['stage_profile', 'scene']);
const REASONS = new Set<string>(['phishing', 'copyright', 'illegal_content', 'impersonation']);
const STATUSES = new Set<string>(['open', 'actioned_suspended', 'dismissed']);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function asNullableString(value: unknown): string | null | undefined {
  if (value === null) return null;
  return typeof value === 'string' ? value : undefined;
}

async function parseJsonSafe(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function throwModerationError(payload: unknown, status: number, fallbackMessage: string): never {
  if (isPlainRecord(payload) && isPlainRecord(payload.error)) {
    const code = asString(payload.error.code);
    const message = asString(payload.error.message);
    if (code && message) throw new ModerationApiError(code, status, message);
  }
  const fallbackCode =
    status === 401
      ? 'ERR_ACCESS_JWT_INVALID'
      : status === 403
        ? 'ERR_FORBIDDEN_ADMIN_ONLY'
        : status === 429
          ? 'ERR_RATE_LIMITED'
          : 'ERR_INTERNAL';
  throw new ModerationApiError(fallbackCode, status, fallbackMessage);
}

function parseAbuseReportView(raw: unknown): AbuseReportView {
  const invalid = () => new ModerationApiError('ERR_INTERNAL', 500, 'Unexpected moderation API payload.');
  if (!isPlainRecord(raw)) throw invalid();
  const id = asString(raw.id);
  const targetType = asString(raw.targetType);
  const targetId = asString(raw.targetId);
  const reason = asString(raw.reason);
  const details = asNullableString(raw.details);
  const status = asString(raw.status);
  const resolutionNote = asNullableString(raw.resolutionNote);
  const resolvedByAdminEmail = asNullableString(raw.resolvedByAdminEmail);
  const createdAt = asString(raw.createdAt);
  const resolvedAt = asNullableString(raw.resolvedAt);

  if (
    !id ||
    !targetType ||
    !TARGET_TYPES.has(targetType) ||
    !targetId ||
    !reason ||
    !REASONS.has(reason) ||
    details === undefined ||
    !status ||
    !STATUSES.has(status) ||
    resolutionNote === undefined ||
    resolvedByAdminEmail === undefined ||
    !createdAt ||
    resolvedAt === undefined
  ) {
    throw invalid();
  }

  return {
    id,
    targetType: targetType as ModerationTargetType,
    targetId,
    reason: reason as ModerationReason,
    details,
    status: status as ModerationReportStatus,
    resolutionNote,
    resolvedByAdminEmail,
    createdAt,
    resolvedAt,
  };
}

function parseAdminAbuseReportItem(raw: unknown): AdminAbuseReportView {
  const base = parseAbuseReportView(raw);
  const record = raw as Record<string, unknown>;
  const targetLabel = asNullableString(record.targetLabel);
  const targetStatus = asNullableString(record.targetStatus);
  const targetOwnerId = asNullableString(record.targetOwnerId);
  const targetOwnerAccountStatus = asNullableString(record.targetOwnerAccountStatus);
  const slaDeadlineAt = asString(record.slaDeadlineAt);
  if (
    targetLabel === undefined ||
    targetStatus === undefined ||
    targetOwnerId === undefined ||
    targetOwnerAccountStatus === undefined ||
    !slaDeadlineAt
  ) {
    throw new ModerationApiError('ERR_INTERNAL', 500, 'Unexpected admin moderation item payload.');
  }
  return {
    ...base,
    targetLabel,
    targetStatus,
    targetOwnerId,
    targetOwnerAccountStatus,
    slaDeadlineAt,
  };
}

// Adapter HTTP 0-Zod cho gửi báo cáo vi phạm (S5) và hàng đợi kiểm duyệt Admin (S9).
export function createHttpModerationAdapter(): ModerationApiPort {
  return {
    async submitReport(input) {
      const response = await fetch('/api/v1/abuse-reports', {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      const payload = await parseJsonSafe(response);
      if (!response.ok) throwModerationError(payload, response.status, 'Unable to submit abuse report.');
      return parseAbuseReportView(payload);
    },

    async listAdminReports(status: ModerationReportStatus) {
      const response = await fetch(`/api/v1/admin/abuse-reports?status=${encodeURIComponent(status)}`, {
        method: 'GET',
        credentials: 'include',
      });
      const payload = await parseJsonSafe(response);
      if (!response.ok) throwModerationError(payload, response.status, 'Unable to load moderation queue.');
      if (!isPlainRecord(payload) || !Array.isArray(payload.items)) {
        throw new ModerationApiError('ERR_INTERNAL', 500, 'Unexpected admin moderation list payload.');
      }
      return payload.items.map(parseAdminAbuseReportItem);
    },

    async resolveAdminReport(
      reportId: string,
      input: { readonly decision: ModerationDecision; readonly resolutionNote: string },
    ) {
      const response = await fetch(`/api/v1/admin/abuse-reports/${encodeURIComponent(reportId)}/resolve`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      const payload = await parseJsonSafe(response);
      if (!response.ok) throwModerationError(payload, response.status, 'Unable to resolve abuse report.');
      return parseAbuseReportView(payload);
    },
  };
}
