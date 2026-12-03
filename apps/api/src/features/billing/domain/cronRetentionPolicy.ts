// Luật miền thuần cho Cron Trigger 02:00 UTC (BR-016, BR-017, BR-050, BR-051, BR-055, TR-4, SPEC-012).

const DAY_MS = 24 * 60 * 60 * 1000;
const QUOTA_RETENTION_DAYS = 7;
const PRODUCT_EVENTS_RETENTION_MONTHS = 13;
const WAITLIST_PURGE_AFTER_BETA_MONTHS = 6;
const R2_ORPHAN_GRACE_MS = DAY_MS;

export interface CleanupCutoffs {
  readonly quotaCutoffUtcDate: string;
  readonly rateLimitCutoffEpochSec: number;
  readonly sessionCutoffIso: string;
  readonly eventsCutoffUtcDate: string;
  readonly shouldPurgeWaitlist: boolean;
  readonly r2OrphanCutoffMs: number;
}

export interface DowngradeStageBlockCandidate {
  readonly id: string;
  readonly presetTier: 'free' | 'pro';
}

export interface R2ObjectSummary {
  readonly key: string;
  readonly uploadedMs: number;
}

function formatUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

// Cộng/trừ số tháng theo lịch UTC, kẹp ngày cuối tháng hợp lệ để tránh tràn tháng (vd 31/3 - 1 tháng -> 28/2).
function addUtcMonths(date: Date, deltaMonths: number): Date {
  const totalMonths = date.getUTCFullYear() * 12 + date.getUTCMonth() + deltaMonths;
  const year = Math.floor(totalMonths / 12);
  const month = ((totalMonths % 12) + 12) % 12;
  const maxDayInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const clampedDay = Math.min(date.getUTCDate(), maxDayInMonth);
  return new Date(
    Date.UTC(
      year,
      month,
      clampedDay,
      date.getUTCHours(),
      date.getUTCMinutes(),
      date.getUTCSeconds(),
      date.getUTCMilliseconds(),
    ),
  );
}

function isWaitlistPurgeDue(now: Date, publicBetaOpenedAtIso?: string): boolean {
  const raw = publicBetaOpenedAtIso?.trim();
  if (!raw) return false;
  const betaOpenedAt = new Date(raw);
  if (!Number.isFinite(betaOpenedAt.getTime())) return false;
  return now.getTime() >= addUtcMonths(betaOpenedAt, WAITLIST_PURGE_AFTER_BETA_MONTHS).getTime();
}

export function computeCleanupCutoffs(now: Date, publicBetaOpenedAtIso?: string): CleanupCutoffs {
  const nowMs = now.getTime();
  const sevenDaysAgoMs = nowMs - QUOTA_RETENTION_DAYS * DAY_MS;
  return {
    quotaCutoffUtcDate: formatUtcDate(new Date(sevenDaysAgoMs)),
    rateLimitCutoffEpochSec: Math.floor(sevenDaysAgoMs / 1000),
    sessionCutoffIso: now.toISOString(),
    eventsCutoffUtcDate: formatUtcDate(addUtcMonths(now, -PRODUCT_EVENTS_RETENTION_MONTHS)),
    shouldPurgeWaitlist: isWaitlistPurgeDue(now, publicBetaOpenedAtIso),
    r2OrphanCutoffMs: nowMs - R2_ORPHAN_GRACE_MS,
  };
}

// Giữ lại tối đa maxFreeBlocks block dùng preset 'free' đầu tiên (đã sắp order_index ASC, id ASC); lưu trữ mọi block 'pro' và dôi.
export function selectBlocksToArchiveOnDowngrade(
  publishedBlocks: readonly DowngradeStageBlockCandidate[],
  maxFreeBlocks: number,
): readonly string[] {
  const freeCap = Math.max(0, Math.floor(maxFreeBlocks));
  let keptFree = 0;
  const toArchive: string[] = [];
  for (const block of publishedBlocks) {
    if (block.presetTier === 'pro') {
      toArchive.push(block.id);
      continue;
    }
    if (keptFree < freeCap) {
      keptFree += 1;
    } else {
      toArchive.push(block.id);
    }
  }
  return toArchive;
}

// Chỉ chọn object R2 không nằm trong 3 tập tham chiếu D1 VÀ đã cũ hơn ngưỡng 24h chống race upload (TR-4, TC-057).
export function selectOrphanR2Keys(
  objects: readonly R2ObjectSummary[],
  referencedKeys: ReadonlySet<string>,
  orphanCutoffMs: number,
): readonly string[] {
  const orphans: string[] = [];
  for (const obj of objects) {
    if (!referencedKeys.has(obj.key) && obj.uploadedMs <= orphanCutoffMs) {
      orphans.push(obj.key);
    }
  }
  return orphans;
}
