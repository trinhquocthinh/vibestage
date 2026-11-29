import type { HealthResponseDto } from '@vibestage/contracts';

// Cổng giao tiếp giữa Application và Infrastructure để kiểm tra sức khỏe API.
export interface SystemHealthPort {
  fetchHealth(): Promise<HealthResponseDto>;
}
