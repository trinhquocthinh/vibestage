import type { AdminAuditLogListResponseDto } from '@vibestage/contracts';
import type { AdminOpsRepositoryPort } from './ports/adminOpsRepositoryPort.js';

// Use case đọc nhật ký lệnh quản trị admin_audit_log mới nhất trước (SPEC-019).
export async function listAdminAuditLogs(
  input: { readonly limit: number },
  deps: { readonly adminOpsRepository: AdminOpsRepositoryPort },
): Promise<AdminAuditLogListResponseDto> {
  const clampedLimit = Math.max(1, Math.min(200, Math.trunc(input.limit)));
  const items = await deps.adminOpsRepository.listAdminAuditLogs(clampedLimit);
  return { items: [...items] };
}
