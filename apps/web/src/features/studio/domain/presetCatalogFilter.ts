// Hạt nhân miền thuần lọc danh mục Kho mẫu S1 theo danh mục & gói (không phụ thuộc package ngoài).
import type { PresetCatalogItem } from './studioState.js';

export type CatalogTierFilter = 'all' | 'free' | 'pro';

export interface CatalogFilterState {
  readonly category: string;
  readonly tier: CatalogTierFilter;
}

export const DEFAULT_CATALOG_FILTER: CatalogFilterState = {
  category: 'all',
  tier: 'all',
};

const CATEGORY_LABELS: Readonly<Record<string, string>> = {
  all: 'All',
  'profile-card': 'Profile Card',
  'kinetic-typography': 'Kinetic Type',
  'retro-frame': 'Retro Frame',
  '3d-showcase': '3D Showcase',
  'retro-os': 'Retro OS',
  'retro-ui': 'Retro OS',
};

export function extractCatalogCategories(presets: readonly PresetCatalogItem[]): readonly string[] {
  const seen = new Set<string>();
  const categories: string[] = [];
  for (const preset of presets) {
    const key = preset.category.trim();
    if (key.length === 0 || seen.has(key)) continue;
    seen.add(key);
    categories.push(key);
  }
  return categories;
}

export function filterPresetCatalog(
  presets: readonly PresetCatalogItem[],
  filter: CatalogFilterState,
): readonly PresetCatalogItem[] {
  return presets.filter((preset) => {
    const matchesCategory = filter.category === 'all' || preset.category === filter.category;
    const matchesTier = filter.tier === 'all' || preset.tier === filter.tier;
    return matchesCategory && matchesTier;
  });
}

export function formatCategoryLabel(category: string): string {
  const key = category.trim().toLowerCase();
  const known = CATEGORY_LABELS[key];
  if (known) return known;
  return key
    .split(/[-_]+/)
    .filter((word) => word.length > 0)
    .map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1)}`)
    .join(' ');
}
