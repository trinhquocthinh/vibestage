import {
  ERROR_CODE,
  type QuotaPolicyPlan,
  type QuotaPolicySnapshotDto,
  type UpdateQuotaPolicyBodyDto,
} from '@vibestage/contracts';
import { AppError } from '@api/shared/errors/AppError.js';
import type { AdminOpsRepositoryPort } from './ports/adminOpsRepositoryPort.js';

interface UpdateAdminQuotaPolicyInput {
  readonly plan: QuotaPolicyPlan;
  readonly adminEmail: string;
  readonly body: UpdateQuotaPolicyBodyDto;
}

interface UpdateAdminQuotaPolicyDeps {
  readonly adminOpsRepository: AdminOpsRepositoryPort;
  readonly now?: () => Date;
  readonly generateAuditLogId?: () => string;
}

// Use case cập nhật ngưỡng mềm quota_policies có hiệu lực tức thì kèm ghi admin_audit_log (TC-068, BR-012, SPEC-019).
export async function updateAdminQuotaPolicy(
  input: UpdateAdminQuotaPolicyInput,
  deps: UpdateAdminQuotaPolicyDeps,
): Promise<QuotaPolicySnapshotDto> {
  const existing = await deps.adminOpsRepository.findQuotaPolicyByPlan(input.plan);
  if (!existing) {
    throw new AppError(ERROR_CODE.ERR_NOT_FOUND, 404, 'Quota policy plan was not found.');
  }

  const nowIso = (deps.now ? deps.now() : new Date()).toISOString();
  const updatedPolicy: QuotaPolicySnapshotDto = {
    plan: existing.plan,
    maxDailySocialExports: input.body.maxDailySocialExports ?? existing.maxDailySocialExports,
    maxActiveStageBlocks: input.body.maxActiveStageBlocks ?? existing.maxActiveStageBlocks,
    maxCarouselSlides: input.body.maxCarouselSlides ?? existing.maxCarouselSlides,
    maxUploadBytes: input.body.maxUploadBytes ?? existing.maxUploadBytes,
    maxDailyExportsPerNetwork: input.body.maxDailyExportsPerNetwork ?? existing.maxDailyExportsPerNetwork,
    updatedAt: nowIso,
  };

  const trimmedNote = input.body.note?.trim() ?? '';
  const auditLogId = deps.generateAuditLogId
    ? deps.generateAuditLogId()
    : `aud_${crypto.randomUUID().replace(/-/gu, '')}`;

  return deps.adminOpsRepository.updateQuotaPolicyWithAudit({
    updatedPolicy,
    auditLogId,
    adminEmail: input.adminEmail,
    auditNote: trimmedNote.length > 0 ? trimmedNote : null,
  });
}
