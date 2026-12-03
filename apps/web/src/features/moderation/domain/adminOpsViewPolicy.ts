// Quy tắc thuần 0-Zod cho các tab vận hành mở rộng Admin S9: Quota Policies, Weekly Funnel & điều kiện Suspend/Revoke.
export type AdminSectionTab = 'queue' | 'quotas' | 'funnel' | 'audit';
export type QuotaPlan = 'guest' | 'free' | 'pro';
export type QuotaNumericField =
  | 'maxDailySocialExports'
  | 'maxActiveStageBlocks'
  | 'maxCarouselSlides'
  | 'maxUploadBytes'
  | 'maxDailyExportsPerNetwork';

export interface QuotaPolicySnapshot {
  readonly plan: QuotaPlan;
  readonly maxDailySocialExports: number;
  readonly maxActiveStageBlocks: number;
  readonly maxCarouselSlides: number;
  readonly maxUploadBytes: number;
  readonly maxDailyExportsPerNetwork: number;
  readonly updatedAt: string;
}

export interface QuotaPolicyDraft {
  readonly maxDailySocialExports: string;
  readonly maxActiveStageBlocks: string;
  readonly maxCarouselSlides: string;
  readonly maxUploadBytes: string;
  readonly maxDailyExportsPerNetwork: string;
  readonly note: string;
}

export interface QuotaPolicyDraftValidation {
  readonly valid: boolean;
  readonly hasChanges: boolean;
  readonly patch: Partial<Record<QuotaNumericField, number>> & { readonly note?: string };
  readonly invalidFields: readonly QuotaNumericField[];
}

const QUOTA_BOUNDS: Readonly<Record<QuotaNumericField, readonly [number, number]>> = {
  maxDailySocialExports: [0, 10_000],
  maxActiveStageBlocks: [0, 100],
  maxCarouselSlides: [1, 10],
  maxUploadBytes: [0, 52_428_800],
  maxDailyExportsPerNetwork: [0, 100_000],
};

const QUOTA_FIELDS: readonly QuotaNumericField[] = [
  'maxDailySocialExports',
  'maxActiveStageBlocks',
  'maxCarouselSlides',
  'maxUploadBytes',
  'maxDailyExportsPerNetwork',
];

export function createQuotaPolicyDraft(policy: QuotaPolicySnapshot): QuotaPolicyDraft {
  return {
    maxDailySocialExports: String(policy.maxDailySocialExports),
    maxActiveStageBlocks: String(policy.maxActiveStageBlocks),
    maxCarouselSlides: String(policy.maxCarouselSlides),
    maxUploadBytes: String(policy.maxUploadBytes),
    maxDailyExportsPerNetwork: String(policy.maxDailyExportsPerNetwork),
    note: '',
  };
}

function parseIntegerInRange(raw: string, min: number, max: number): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/u.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) return null;
  return parsed;
}

// Kiểm tra 5 ngưỡng quota theo biên SPEC-019 và tạo sparse patch chỉ gồm trường thay đổi.
export function validateQuotaPolicyDraft(
  draft: QuotaPolicyDraft,
  original: QuotaPolicySnapshot,
): QuotaPolicyDraftValidation {
  const invalidFields: QuotaNumericField[] = [];
  const patch: Partial<Record<QuotaNumericField, number>> & { note?: string } = {};
  let numericChanges = 0;

  for (const field of QUOTA_FIELDS) {
    const [min, max] = QUOTA_BOUNDS[field];
    const parsed = parseIntegerInRange(draft[field], min, max);
    if (parsed === null) {
      invalidFields.push(field);
      continue;
    }
    if (parsed !== original[field]) {
      patch[field] = parsed;
      numericChanges += 1;
    }
  }

  const trimmedNote = draft.note.trim();
  if (trimmedNote.length > 500) {
    return { valid: false, hasChanges: numericChanges > 0, patch, invalidFields };
  }
  if (numericChanges > 0 && trimmedNote.length > 0) {
    patch.note = trimmedNote;
  }

  return {
    valid: invalidFields.length === 0,
    hasChanges: numericChanges > 0,
    patch,
    invalidFields,
  };
}

// Chỉ bật Suspend Account khi đối tượng có chủ sở hữu chưa bị khóa (BR-052, TC-069).
export function canSuspendReportAccount(report: {
  readonly targetOwnerId: string | null;
  readonly targetOwnerAccountStatus: string | null;
}): boolean {
  return report.targetOwnerId !== null && report.targetOwnerAccountStatus !== 'suspended';
}

// Chỉ bật Revoke Handle khi đối tượng là StageProfile và handle chưa bắt đầu bằng 'revoked-' (BR-053, TC-072).
export function canRevokeReportHandle(report: {
  readonly targetType: 'stage_profile' | 'scene';
  readonly targetLabel: string | null;
}): boolean {
  if (report.targetType !== 'stage_profile' || !report.targetLabel) return false;
  return !report.targetLabel.trim().toLowerCase().startsWith('revoked-');
}

// Định dạng tỷ lệ [0, 1] thành chuỗi phần trăm dạng số tabular-nums (vd 0.4256 -> "42.6%").
export function formatPercentRatio(ratio: number): string {
  const clamped = Number.isFinite(ratio) ? Math.max(0, Math.min(1, ratio)) : 0;
  return `${(clamped * 100).toFixed(1)}%`;
}

// Nhận diện trạng thái phễu tuần rỗng khi chưa có sự kiện và chưa có lượt đăng ký nào.
export function isWeeklyFunnelEmpty(data: {
  readonly totalEvents: number;
  readonly weeks: ReadonlyArray<{ readonly totalSignups: number }>;
}): boolean {
  return data.totalEvents === 0 && data.weeks.every((week) => week.totalSignups === 0);
}

// Tóm tắt phân rã nguồn đăng ký theo thứ tự ổn định (nhiều nhất trước, rồi alphabet).
export function formatSignupSourcesSummary(sources: Readonly<Record<string, number>>): string {
  const entries = Object.entries(sources)
    .filter(([, count]) => count > 0)
    .sort((a, b) => (b[1] !== a[1] ? b[1] - a[1] : a[0].localeCompare(b[0])));
  if (entries.length === 0) return '—';
  return entries.map(([source, count]) => `${source}: ${count}`).join(' · ');
}
