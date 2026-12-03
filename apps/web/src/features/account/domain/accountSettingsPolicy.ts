// Quy tắc thuần 0-Zod cho trang Cài đặt Tài khoản S8 (/settings): monogram initials, xác nhận "DELETE" và thống kê Stage (SPEC-014, SPEC-015).
export interface AccountStageOverviewInput {
  readonly profile: {
    readonly handle: string;
    readonly blocks: ReadonlyArray<{ readonly status: string }>;
  } | null;
  readonly profileViews: number;
  readonly scenes: ReadonlyArray<{ readonly remixCount: number }>;
}

export interface AccountStageStatsSummary {
  readonly handle: string | null;
  readonly profileViews: number;
  readonly sceneCount: number;
  readonly totalRemixes: number;
  readonly activeBlockCount: number;
}

// Tạo monogram 2 chữ cái đầu từ tên hiển thị (không tải ảnh avatar từ CDN ngoài theo BR-041).
export function computeInitials(displayName: string): string {
  const parts = displayName
    .trim()
    .split(/\s+/u)
    .filter((p) => p.length > 0);
  if (parts.length === 0) return 'VS';
  if (parts.length === 1) {
    return parts[0]!.slice(0, 2).toUpperCase();
  }
  const first = parts[0]![0] ?? '';
  const last = parts[parts.length - 1]![0] ?? '';
  return `${first}${last}`.toUpperCase() || 'VS';
}

// Chỉ cho phép xóa cứng tài khoản khi chuỗi nhập khớp tuyệt đối "DELETE" (BR-044, TC-040).
export function isExactDeleteConfirmation(input: string): boolean {
  return input === 'DELETE';
}

// Tổng hợp các chỉ số thực tế của tài khoản từ GET /api/v1/stage-profiles/me (SPEC-015).
export function summarizeStageStats(input: AccountStageOverviewInput): AccountStageStatsSummary {
  const activeBlockCount = input.profile
    ? input.profile.blocks.filter((b) => b.status === 'published').length
    : 0;
  const totalRemixes = input.scenes.reduce((sum, s) => sum + Math.max(0, s.remixCount), 0);
  return {
    handle: input.profile?.handle ?? null,
    profileViews: Math.max(0, input.profileViews),
    sceneCount: input.scenes.length,
    totalRemixes,
    activeBlockCount,
  };
}
