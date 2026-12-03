import type { AdminQuotaPolicyListResponseDto } from '@vibestage/contracts';
import type { AdminOpsRepositoryPort } from './ports/adminOpsRepositoryPort.js';

// Use case đọc danh sách ngưỡng mềm quota_policies (guest/free/pro) cho bảng quản trị S9 (SPEC-019).
export async function listAdminQuotaPolicies(deps: {
  readonly adminOpsRepository: AdminOpsRepositoryPort;
}): Promise<AdminQuotaPolicyListResponseDto> {
  const items = await deps.adminOpsRepository.listQuotaPolicies();
  return { items: [...items] };
}
