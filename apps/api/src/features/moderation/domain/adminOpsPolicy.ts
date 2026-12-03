const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MS_PER_WEEK = 7 * MS_PER_DAY;
const ACTIVATION_WINDOW_MS = 60_000;
const VIRAL_SIGNUP_SOURCES = new Set(['remix', 'badge', 'footer', 'embed']);

export interface WeeklyFunnelEventRecord {
  readonly name: string;
  readonly measurementId: string;
  readonly elapsedMs: number | null;
  readonly occurredAt: string;
}

export interface WeeklyFunnelSignupRecord {
  readonly signupSource: string | null;
  readonly createdAt: string;
}

interface WeeklyFunnelPoint {
  readonly weekStartUtc: string;
  readonly openedSessions: number;
  readonly activated60sSessions: number;
  readonly activationRate60s: number;
  readonly totalSignups: number;
  readonly viralSignups: number;
  readonly viralSignupRate: number;
  readonly signupSources: Record<string, number>;
  readonly proIntentCount: number;
}

interface WeekAccumulator {
  readonly openedIds: Set<string>;
  readonly activatedIds: Set<string>;
  totalSignups: number;
  viralSignups: number;
  readonly signupSources: Record<string, number>;
  proIntentCount: number;
}

// Sinh handle tạm dạng revoked-<8 ký tự chữ-số sạch bỏ tiền tố prf_>, hỗ trợ hậu tố khi trùng UNIQUE (SPEC-019, BR-053).
export function buildRevokedTemporaryHandle(profileId: string, collisionSuffix?: string): string {
  const withoutPrefix = profileId.replace(/^[a-z]+_/iu, '');
  const cleaned = withoutPrefix.toLowerCase().replace(/[^a-z0-9]/gu, '');
  const baseToken = (cleaned.length > 0 ? cleaned : 'profile').slice(0, 8);
  const cleanSuffix = collisionSuffix ? collisionSuffix.toLowerCase().replace(/[^a-z0-9]/gu, '') : '';
  const safeSuffix = cleanSuffix.length > 0 ? `-${cleanSuffix}` : '';
  return `revoked-${baseToken}${safeSuffix}`;
}

// Kiểm tra handle đã được thu hồi trước đó chưa để chặn thu hồi lặp (BR-053).
export function isAlreadyRevokedHandle(handle: string): boolean {
  return handle.trim().toLowerCase().startsWith('revoked-');
}

// Tính mốc 00:00:00.000Z ngày Thứ Hai UTC của tuần chứa timestamp truyền vào.
export function startOfUtcWeekIso(timestampMs: number): string {
  const date = new Date(timestampMs);
  const utcDay = date.getUTCDay();
  const offsetDays = utcDay === 0 ? 6 : utcDay - 1;
  const mondayUtcMs =
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - offsetDays * MS_PER_DAY;
  return new Date(mondayUtcMs).toISOString();
}

function createEmptyWeekAccumulator(): WeekAccumulator {
  return {
    openedIds: new Set(),
    activatedIds: new Set(),
    totalSignups: 0,
    viralSignups: 0,
    signupSources: {},
    proIntentCount: 0,
  };
}

function roundRatio(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Math.min(1, Math.round((numerator / denominator) * 10_000) / 10_000);
}

// Tổng hợp chỉ số phễu sản phẩm theo tuần UTC: kích hoạt 60s, nguồn đăng ký viral và ý định nâng cấp Pro (SPEC-017, SPEC-019).
export function aggregateWeeklyFunnel(
  events: readonly WeeklyFunnelEventRecord[],
  signups: readonly WeeklyFunnelSignupRecord[],
  nowIso: string,
  weeksCount: number,
): { readonly weeks: WeeklyFunnelPoint[]; readonly totalEvents: number } {
  const count = Math.max(1, Math.min(52, Math.trunc(weeksCount)));
  const currentWeekStartMs = Date.parse(startOfUtcWeekIso(Date.parse(nowIso)));
  const buckets = new Map<string, WeekAccumulator>();

  for (let i = count - 1; i >= 0; i -= 1) {
    buckets.set(new Date(currentWeekStartMs - i * MS_PER_WEEK).toISOString(), createEmptyWeekAccumulator());
  }

  let totalEvents = 0;
  for (const ev of events) {
    const ms = Date.parse(ev.occurredAt);
    if (!Number.isFinite(ms)) continue;
    const acc = buckets.get(startOfUtcWeekIso(ms));
    if (!acc) continue;
    totalEvents += 1;
    if (ev.name === 'preset_opened') acc.openedIds.add(ev.measurementId);
    if (
      ev.name === 'social_export_committed' &&
      ev.elapsedMs !== null &&
      ev.elapsedMs >= 0 &&
      ev.elapsedMs <= ACTIVATION_WINDOW_MS
    ) {
      acc.activatedIds.add(ev.measurementId);
    }
    if (ev.name === 'pro_intent_clicked') acc.proIntentCount += 1;
  }

  for (const signup of signups) {
    const ms = Date.parse(signup.createdAt);
    if (!Number.isFinite(ms)) continue;
    const acc = buckets.get(startOfUtcWeekIso(ms));
    if (!acc) continue;
    const normalizedSource = signup.signupSource?.trim().toLowerCase() || 'direct';
    acc.totalSignups += 1;
    if (VIRAL_SIGNUP_SOURCES.has(normalizedSource)) acc.viralSignups += 1;
    acc.signupSources[normalizedSource] = (acc.signupSources[normalizedSource] ?? 0) + 1;
  }

  const weeks: WeeklyFunnelPoint[] = Array.from(buckets.entries()).map(([weekStartUtc, acc]) => ({
    weekStartUtc,
    openedSessions: acc.openedIds.size,
    activated60sSessions: acc.activatedIds.size,
    activationRate60s: roundRatio(acc.activatedIds.size, acc.openedIds.size),
    totalSignups: acc.totalSignups,
    viralSignups: acc.viralSignups,
    viralSignupRate: roundRatio(acc.viralSignups, acc.totalSignups),
    signupSources: acc.signupSources,
    proIntentCount: acc.proIntentCount,
  }));

  return { weeks, totalEvents };
}
