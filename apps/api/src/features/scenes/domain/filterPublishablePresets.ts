export interface PublishablePresetCandidate {
  readonly status: string;
  readonly licenseVerified: boolean;
  readonly tier: string;
  readonly category: string;
}

export interface PresetCatalogFilter {
  readonly category?: string | undefined;
  readonly tier?: string | undefined;
}

// Lọc kho mẫu cảnh công khai theo SPEC-001, BR-004 và BR-006: chỉ giữ mẫu active đã xác thực bản quyền.
export function filterPublishablePresets<T extends PublishablePresetCandidate>(
  presets: readonly T[],
  filter: PresetCatalogFilter = {},
): T[] {
  return presets.filter((preset) => {
    if (preset.status !== 'active' || !preset.licenseVerified) {
      return false;
    }
    if (filter.tier !== undefined && preset.tier !== filter.tier) {
      return false;
    }
    if (filter.category !== undefined && preset.category !== filter.category) {
      return false;
    }
    return true;
  });
}
