import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { PresetCatalogItem } from '../../../application/orchestrateStudioActions.js';
import type { PresetCatalogSnapshot } from '../../../application/usePresetCatalog.js';
import { PresetCatalogPage } from './PresetCatalogPage.js';

const PRESETS: readonly PresetCatalogItem[] = [
  {
    id: 'preset_3d_tilt',
    slug: '3d-tilt-card',
    name: '3D Glass Tilt Card',
    category: 'profile-card',
    tier: 'free',
    status: 'active',
    schemaVersion: 1,
    thumbnailUrl: null,
    parameterGroups: [],
  },
  {
    id: 'preset_glitch_type',
    slug: 'glitch-kinetic-type',
    name: 'Glitch Kinetic Type',
    category: 'kinetic-type',
    tier: 'free',
    status: 'active',
    schemaVersion: 1,
    thumbnailUrl: null,
    parameterGroups: [],
  },
  {
    id: 'preset_polaroid_film',
    slug: 'polaroid-retro-film',
    name: 'Polaroid Retro Film',
    category: 'retro-photo',
    tier: 'free',
    status: 'active',
    schemaVersion: 1,
    thumbnailUrl: null,
    parameterGroups: [],
  },
  {
    id: 'preset_cube_showcase',
    slug: '3d-cube-showcase',
    name: 'Interactive 3D Cube Showcase',
    category: '3d-showcase',
    tier: 'pro',
    status: 'active',
    schemaVersion: 1,
    thumbnailUrl: null,
    parameterGroups: [],
  },
  {
    id: 'preset_win95_card',
    slug: 'win95-nostalgia-card',
    name: 'Win95 Nostalgia Card',
    category: 'retro-ui',
    tier: 'free',
    status: 'active',
    schemaVersion: 1,
    thumbnailUrl: null,
    parameterGroups: [],
  },
  {
    id: 'preset_variable_font',
    slug: 'variable-kinetic-font',
    name: 'Variable Kinetic Font',
    category: 'kinetic-type',
    tier: 'free',
    status: 'active',
    schemaVersion: 1,
    thumbnailUrl: null,
    parameterGroups: [],
  },
  {
    id: 'preset_conway_life',
    slug: 'conway-generative-life',
    name: 'Conway Generative Background',
    category: 'generative-grid',
    tier: 'pro',
    status: 'active',
    schemaVersion: 1,
    thumbnailUrl: null,
    parameterGroups: [],
  },
  {
    id: 'preset_flip_card',
    slug: '3d-profile-flip-card',
    name: '3D Profile Flip Card',
    category: 'profile-card',
    tier: 'pro',
    status: 'active',
    schemaVersion: 1,
    thumbnailUrl: null,
    parameterGroups: [],
  },
];

function renderSnapshot(snapshot: PresetCatalogSnapshot): string {
  return renderToStaticMarkup(<PresetCatalogPage initialSnapshot={snapshot} />);
}

describe('PresetCatalogPage (S1)', () => {
  it('hiển thị đúng trạng thái Đang tải với 6 thẻ skeleton tỷ lệ 4:3 và header đầy đủ', () => {
    const html = renderSnapshot({
      status: 'loading',
      presets: [],
      filter: { category: 'all', tier: 'all' },
      errorMessage: null,
    });
    expect(html).toContain('VibeStage');
    expect(html).toContain('data-testid="catalog-skeleton-grid"');
    const skeletonCount = html.match(/vs-catalog-card--skeleton/g)?.length ?? 0;
    expect(skeletonCount).toBe(6);
    expect(html).not.toContain('<canvas');
  });

  it('hiển thị đúng trạng thái Có dữ liệu với đủ 8 preset Đợt 1, 0 WebGL canvas, radiogroup gói và CTA', () => {
    const html = renderSnapshot({
      status: 'ready',
      presets: PRESETS,
      filter: { category: 'all', tier: 'all' },
      errorMessage: null,
    });
    expect(html).toContain('data-testid="catalog-hero-cta"');
    expect(html).toContain('Customize 3D Tilt Card');
    expect(html).toContain('role="radiogroup"');
    expect(html).toContain('Showing 8 of 8 presets');
    expect(html).toContain('3D Glass Tilt Card');
    expect(html).toContain('Glitch Kinetic Type');
    expect(html).toContain('Polaroid Retro Film');
    expect(html).toContain('Interactive 3D Cube Showcase');
    expect(html).toContain('Win95 Nostalgia Card');
    expect(html).toContain('Variable Kinetic Font');
    expect(html).toContain('Conway Generative Background');
    expect(html).toContain('3D Profile Flip Card');
    expect(html).toContain('vs-catalog-card__mock--variable');
    expect(html).toContain('vs-catalog-card__mock--conway');
    expect(html).toContain('vs-catalog-card__mock--flip');
    expect(html).toContain('data-testid="catalog-open-3d-tilt-card"');
    expect(html).toContain('data-testid="catalog-open-3d-profile-flip-card"');
    expect(html).not.toContain('<canvas');
    expect(html).not.toContain('Next.js + Three.js + WebGL');
  });

  it('lọc đúng 3 preset Pro và hiển thị trạng thái Rỗng khi bộ lọc không khớp mẫu nào kèm nút View all presets', () => {
    const proHtml = renderSnapshot({
      status: 'ready',
      presets: PRESETS,
      filter: { category: 'all', tier: 'pro' },
      errorMessage: null,
    });
    expect(proHtml).toContain('Showing 3 of 8 presets');

    const emptyHtml = renderSnapshot({
      status: 'ready',
      presets: PRESETS,
      filter: { category: 'kinetic-type', tier: 'pro' },
      errorMessage: null,
    });
    expect(emptyHtml).toContain('data-testid="catalog-reset-filters-btn"');
    expect(emptyHtml).toContain('View all presets');
  });

  it('hiển thị trạng thái Lỗi kèm mã ERR_*, nút retry và vẫn giữ header điều hướng', () => {
    const html = renderSnapshot({
      status: 'error',
      presets: [],
      filter: { category: 'all', tier: 'all' },
      errorMessage: 'ERR_INTERNAL: Failed to fetch scene presets.',
    });
    expect(html).toContain('VibeStage');
    expect(html).toContain('System Status');
    expect(html).toContain('role="alert"');
    expect(html).toContain('ERR_INTERNAL');
    expect(html).toContain('data-testid="catalog-retry-btn"');
  });
});
