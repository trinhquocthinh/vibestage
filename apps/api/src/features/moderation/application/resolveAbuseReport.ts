import { ERROR_CODE, type AbuseReportDto, type ResolveAbuseReportBodyDto } from '@vibestage/contracts';
import { AppError } from '@api/shared/errors/AppError.js';
import { resolveAbuseReportTransition } from '../domain/evaluateAbuseReportPolicy.js';
import type { ModerationRepositoryPort } from './ports/moderationRepositoryPort.js';

interface ResolveAbuseReportInput {
  readonly reportId: string;
  readonly adminEmail: string;
  readonly body: ResolveAbuseReportBodyDto;
}

interface ResolveAbuseReportDeps {
  readonly moderationRepository: ModerationRepositoryPort;
  readonly now?: () => Date;
  readonly generateAuditLogId?: () => string;
}

// Use case Admin xử lý báo cáo (suspend/dismiss) nguyên tử kèm nhật ký admin_audit_log (TC-037, SPEC-019).
export async function resolveAbuseReport(
  input: ResolveAbuseReportInput,
  deps: ResolveAbuseReportDeps,
): Promise<AbuseReportDto> {
  const existing = await deps.moderationRepository.findAbuseReportById(input.reportId);
  if (!existing) {
    throw new AppError(ERROR_CODE.ERR_NOT_FOUND, 404, 'Abuse report was not found.');
  }

  const transition = resolveAbuseReportTransition({
    currentStatus: existing.status,
    decision: input.body.decision,
    resolutionNote: input.body.resolutionNote,
  });

  const nowIso = (deps.now ? deps.now() : new Date()).toISOString();
  const auditLogId = deps.generateAuditLogId
    ? deps.generateAuditLogId()
    : `aud_${crypto.randomUUID().replace(/-/gu, '')}`;

  const updated = await deps.moderationRepository.resolveAbuseReportAtomically({
    reportId: existing.id,
    nextStatus: transition.nextStatus,
    resolutionNote: transition.normalizedNote,
    resolvedByAdminEmail: input.adminEmail,
    resolvedAt: nowIso,
    shouldSuspendTarget: transition.shouldSuspendTarget,
    targetType: existing.targetType,
    targetId: existing.targetId,
    auditLogId,
    auditAction: transition.auditAction,
  });

  if (!updated) {
    throw new AppError(ERROR_CODE.ERR_BAD_REQUEST, 400, 'This abuse report has already been resolved.');
  }

  return updated;
}
