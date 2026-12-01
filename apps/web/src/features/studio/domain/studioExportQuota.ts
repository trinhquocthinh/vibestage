// Quy đổi hạn mức xuất ảnh trong ngày theo gói phiên cho Studio Header & Export Modal (BR-012, BR-013, DC §5).
import type { StudioSessionIdentity } from './studioState.js';

const DEFAULT_PLAN_DAILY_EXPORT_LIMIT = {
  guest: 3,
  free: 20,
  pro: 500,
} as const;

interface DisplayedExportQuota {
  readonly remaining: number;
  readonly maxDaily: number;
}

export function resolveDisplayedExportQuota(
  sessionUser: StudioSessionIdentity | null | undefined,
  remainingDailyQuota: number | null | undefined,
): DisplayedExportQuota {
  const plan = sessionUser?.subscriptionPlan ?? 'guest';
  const maxDaily = DEFAULT_PLAN_DAILY_EXPORT_LIMIT[plan];
  const remaining = typeof remainingDailyQuota === 'number' ? Math.max(0, remainingDailyQuota) : maxDaily;
  return { remaining, maxDaily };
}
