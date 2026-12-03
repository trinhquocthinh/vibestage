import type { AbuseReportStatus, AdminAbuseReportListResponseDto } from '@vibestage/contracts';
import { computeAbuseReportSlaDeadline } from '../domain/evaluateAbuseReportPolicy.js';
import type { ModerationRepositoryPort } from './ports/moderationRepositoryPort.js';

interface ListAdminAbuseReportsInput {
  readonly status: AbuseReportStatus;
}

interface ListAdminAbuseReportsDeps {
  readonly moderationRepository: ModerationRepositoryPort;
}

// Use case tải hàng đợi báo cáo vi phạm cho Admin kèm hạn SLA 24h (SPEC-013, SPEC-019, BR-047).
export async function listAdminAbuseReports(
  input: ListAdminAbuseReportsInput,
  deps: ListAdminAbuseReportsDeps,
): Promise<AdminAbuseReportListResponseDto> {
  const records = await deps.moderationRepository.listAdminAbuseReports(input.status);
  return {
    items: records.map((record) => ({
      ...record,
      slaDeadlineAt: computeAbuseReportSlaDeadline(record.createdAt),
    })),
  };
}
