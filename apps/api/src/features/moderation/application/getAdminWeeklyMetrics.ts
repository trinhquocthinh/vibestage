import type { AdminWeeklyMetricsResponseDto } from '@vibestage/contracts';
import { aggregateWeeklyFunnel, startOfUtcWeekIso } from '../domain/adminOpsPolicy.js';
import type { WeeklyMetricsRepositoryPort } from './ports/adminOpsRepositoryPort.js';

const MS_PER_WEEK = 7 * 24 * 60 * 60 * 1000;

interface GetAdminWeeklyMetricsInput {
  readonly weeks: number;
}

interface GetAdminWeeklyMetricsDeps {
  readonly weeklyMetricsRepository: WeeklyMetricsRepositoryPort;
  readonly now?: () => Date;
}

// Use case tổng hợp chỉ số phễu tuần (kích hoạt 60s, đăng ký viral, ý định Pro) cho bảng quản trị S9 (SPEC-017, SPEC-019).
export async function getAdminWeeklyMetrics(
  input: GetAdminWeeklyMetricsInput,
  deps: GetAdminWeeklyMetricsDeps,
): Promise<AdminWeeklyMetricsResponseDto> {
  const now = deps.now ? deps.now() : new Date();
  const nowIso = now.toISOString();
  const clampedWeeks = Math.max(1, Math.min(52, Math.trunc(input.weeks)));
  const currentWeekStartMs = Date.parse(startOfUtcWeekIso(now.getTime()));
  const sinceIso = new Date(currentWeekStartMs - (clampedWeeks - 1) * MS_PER_WEEK).toISOString();

  const [events, signups] = await Promise.all([
    deps.weeklyMetricsRepository.listEventsSince(sinceIso),
    deps.weeklyMetricsRepository.listSignupsSince(sinceIso),
  ]);

  return aggregateWeeklyFunnel(events, signups, nowIso, clampedWeeks);
}
