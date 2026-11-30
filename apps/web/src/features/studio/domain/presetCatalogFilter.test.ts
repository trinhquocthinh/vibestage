import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CATALOG_FILTER,
  extractCatalogCategories,
  filterPresetCatalog,
  formatCategoryLabel,
} from './presetCatalogFilter.js';
import type { PresetCatalogItem } from './studioState.js';

function makePreset(
  id: string,
  slug: string,
  name: string,
  category: string,
  tier: 'free' | 'pro',
): PresetCatalogItem {
  return {
    id,
    slug,
    name,
    category,
    tier,
    status: 'active',
    schemaVersion: 1,
    thumbnailUrl: null,
    parameterGroups: [],
  };
}

const FIVE_PRESETS: readonly PresetCatalogItem[] = [
  makePreset('preset_3d_tilt', '3d-tilt-card', '3D Glass Tilt Card', 'profile-card', 'free'),
  makePreset(
    'preset_glitch_type',
    'glitch-kinetic-type',
    'Glitch Kinetic Type',
    'kinetic-typography',
    'free',
  ),
  makePreset('preset_polaroid_film', 'polaroid-retro-film', 'Polaroid Retro Film', 'retro-frame', 'free'),
  makePreset(
    'preset_cube_showcase',
    '3d-cube-showcase',
    'Interactive 3D Cube Showcase',
    '3d-showcase',
    'pro',
  ),
  makePreset('preset_win95_card', 'win95-nostalgia-card', 'Win95 Nostalgia Card', 'retro-os', 'free'),
];

describe('presetCatalogFilter domain', () => {
  it('trích xuất danh mục duy nhất theo thứ tự xuất hiện đầu tiên', () => {
    const duplicated = [...FIVE_PRESETS, FIVE_PRESETS[0]!];
    expect(extractCatalogCategories(duplicated)).toEqual([
      'profile-card',
      'kinetic-typography',
      'retro-frame',
      '3d-showcase',
      'retro-os',
    ]);
    expect(extractCatalogCategories([])).toEqual([]);
  });

  it('lọc chính xác theo category, tier (all/free/pro) và tổ hợp rỗng', () => {
    expect(filterPresetCatalog(FIVE_PRESETS, DEFAULT_CATALOG_FILTER)).toHaveLength(5);

    const proOnly = filterPresetCatalog(FIVE_PRESETS, { category: 'all', tier: 'pro' });
    expect(proOnly.map((item) => item.slug)).toEqual(['3d-cube-showcase']);

    const freeOnly = filterPresetCatalog(FIVE_PRESETS, { category: 'all', tier: 'free' });
    expect(freeOnly).toHaveLength(4);

    const retroOnly = filterPresetCatalog(FIVE_PRESETS, { category: 'retro-frame', tier: 'free' });
    expect(retroOnly.map((item) => item.slug)).toEqual(['polaroid-retro-film']);

    const emptyMatch = filterPresetCatalog(FIVE_PRESETS, { category: 'profile-card', tier: 'pro' });
    expect(emptyMatch).toEqual([]);
  });

  it('định dạng nhãn danh mục chuẩn giao diện và fallback kebab-case', () => {
    expect(formatCategoryLabel('all')).toBe('All');
    expect(formatCategoryLabel('profile-card')).toBe('Profile Card');
    expect(formatCategoryLabel('kinetic-typography')).toBe('Kinetic Type');
    expect(formatCategoryLabel('retro-frame')).toBe('Retro Frame');
    expect(formatCategoryLabel('3d-showcase')).toBe('3D Showcase');
    expect(formatCategoryLabel('retro-os')).toBe('Retro OS');
    expect(formatCategoryLabel('retro-ui')).toBe('Retro OS');
    expect(formatCategoryLabel('launch-hero')).toBe('Launch Hero');
  });
});
