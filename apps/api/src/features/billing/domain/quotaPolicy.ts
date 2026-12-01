type QuotaPlan = 'guest' | 'free' | 'pro';

export interface QuotaPolicySnapshot {
  readonly plan: QuotaPlan;
  readonly maxDailySocialExports: number;
  readonly maxActiveStageBlocks: number;
  readonly maxCarouselSlides: number;
  readonly maxUploadBytes: number;
  readonly maxDailyExportsPerNetwork: number;
  readonly updatedAt: string;
}

function toNonNegativeInt(value: number): number {
  if (!Number.isFinite(value) || value < 0) {
    return 0;
  }
  return Math.trunc(value);
}

// Chuẩn hóa bản ghi QuotaPolicy đọc từ kho cấu hình thành các ngưỡng số nguyên không âm (BR-012).
export function normalizeQuotaPolicy(raw: QuotaPolicySnapshot): QuotaPolicySnapshot {
  return {
    plan: raw.plan,
    maxDailySocialExports: toNonNegativeInt(raw.maxDailySocialExports),
    maxActiveStageBlocks: toNonNegativeInt(raw.maxActiveStageBlocks),
    maxCarouselSlides: toNonNegativeInt(raw.maxCarouselSlides),
    maxUploadBytes: toNonNegativeInt(raw.maxUploadBytes),
    maxDailyExportsPerNetwork: toNonNegativeInt(raw.maxDailyExportsPerNetwork),
    updatedAt: raw.updatedAt,
  };
}

// Trả về trần dung lượng tải ảnh hiệu lực từ QuotaPolicy động; lùi về fallback nếu chưa cấu hình dương (BR-007, BR-012).
export function resolvePosterByteLimit(
  policy: { readonly maxUploadBytes: number } | null | undefined,
  fallbackBytes: number,
): number {
  if (!policy || !Number.isFinite(policy.maxUploadBytes) || policy.maxUploadBytes <= 0) {
    return fallbackBytes;
  }
  return Math.trunc(policy.maxUploadBytes);
}
