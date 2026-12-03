import type { ScenePresetSummaryDto } from '@vibestage/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { loadPresetCatalog } from './loadPresetCatalog.js';
import { StudioApiError, type StudioApiPort } from './ports/studioApiPort.js';
import { usePresetCatalog } from './usePresetCatalog.js';

const SAMPLE_PRESETS: readonly ScenePresetSummaryDto[] = [
  {
    id: 'preset_3d_tilt',
    slug: '3d-tilt-card',
    name: '3D Glass Tilt Card',
    category: 'profile-card',
    tier: 'free',
    status: 'active',
    schemaVersion: 1,
    thumbnailUrl: null,
    heroKeyframe: { cameraPosition: [0, 0, 5.4], cameraTarget: [0, 0, 0], fovDeg: 36 },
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
    heroKeyframe: { cameraPosition: [0, 0, 6], cameraTarget: [0, 0, 0], fovDeg: 36 },
    parameterGroups: [],
  },
];

function makeApiPort(overrides: Partial<StudioApiPort> = {}): StudioApiPort {
  return {
    listPresets: vi.fn(async () => SAMPLE_PRESETS),
    getSessionUser: vi.fn(async () => null),
    getSceneById: vi.fn(async () => {
      throw new Error('not called');
    }),
    createDraftScene: vi.fn(async () => {
      throw new Error('not called');
    }),
    publishSceneWithPoster: vi.fn(async () => {
      throw new Error('not called');
    }),
    unpublishScene: vi.fn(async () => {
      throw new Error('not called');
    }),
    ...overrides,
  };
}

function CatalogProbe() {
  const catalog = usePresetCatalog(makeApiPort());
  return (
    <output
      data-status={catalog.status}
      data-category={catalog.filter.category}
      data-tier={catalog.filter.tier}
      data-reset-cb={typeof catalog.onResetFilters}
      data-retry-cb={typeof catalog.onRetry}
      data-cat-cb={typeof catalog.onCategoryChange}
      data-tier-cb={typeof catalog.onTierChange}
    >
      {catalog.status}
    </output>
  );
}

describe('usePresetCatalog', () => {
  it('khởi tạo ở trạng thái loading với filter mặc định và đủ callbacks', () => {
    const html = renderToStaticMarkup(<CatalogProbe />);
    expect(html).toContain('data-status="loading"');
    expect(html).toContain('data-category="all"');
    expect(html).toContain('data-tier="all"');
    expect(html).toContain('data-reset-cb="function"');
    expect(html).toContain('data-retry-cb="function"');
    expect(html).toContain('data-cat-cb="function"');
    expect(html).toContain('data-tier-cb="function"');
  });

  it('loadPresetCatalog nạp danh mục thành công và bảo toàn mã lỗi ERR_* khi API lỗi', async () => {
    const ready = await loadPresetCatalog(makeApiPort());
    expect(ready.status).toBe('ready');
    expect(ready.presets).toHaveLength(2);
    expect(ready.errorMessage).toBeNull();

    const apiError = await loadPresetCatalog(
      makeApiPort({
        listPresets: vi.fn(async () => Promise.reject(new StudioApiError('ERR_INTERNAL', 'D1 offline', 503))),
      }),
    );
    expect(apiError.status).toBe('error');
    expect(apiError.presets).toEqual([]);
    expect(apiError.errorMessage).toContain('ERR_INTERNAL');

    const genericError = await loadPresetCatalog(
      makeApiPort({
        listPresets: vi.fn(async () => Promise.reject(new Error('Connection refused'))),
      }),
    );
    expect(genericError.status).toBe('error');
    expect(genericError.errorMessage).toBe('ERR_INTERNAL: Connection refused');

    const prefixedError = await loadPresetCatalog(
      makeApiPort({
        listPresets: vi.fn(async () => Promise.reject(new Error('ERR_UPSTREAM_TIMEOUT: Gateway timed out'))),
      }),
    );
    expect(prefixedError.errorMessage).toBe('ERR_UPSTREAM_TIMEOUT: Gateway timed out');
  });
});
