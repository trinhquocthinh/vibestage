import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { PresetCatalogItem, StudioEditorState } from '../../../application/orchestrateStudioActions.js';
import { StudioPage } from './StudioPage.js';

const PRESET_TILT: PresetCatalogItem = {
  id: 'preset_3d_tilt',
  slug: '3d-tilt-card',
  name: '3D Glass Tilt Card',
  category: 'profile-card',
  tier: 'free',
  status: 'active',
  schemaVersion: 1,
  thumbnailUrl: null,
  parameterGroups: [
    {
      key: 'copy',
      label: 'Copy',
      parameters: [
        {
          type: 'string',
          key: 'headline',
          label: 'Card Headline',
          defaultValue: 'Design Engineer',
          maxLength: 56,
        },
      ],
    },
  ],
};

const BASE_STATE: StudioEditorState = {
  status: 'ready',
  presets: [PRESET_TILT],
  activePreset: PRESET_TILT,
  sceneId: null,
  title: '3D Glass Tilt Card',
  titleError: null,
  validParameters: { headline: 'Design Engineer' },
  draftInputs: { headline: 'Design Engineer' },
  fieldErrors: {},
  loadError: null,
  isPublishing: false,
  publishError: null,
  handoffNotice: null,
  sessionUser: null,
  publishedScene: null,
};

function renderStudio(state: StudioEditorState): string {
  return renderToStaticMarkup(<StudioPage initialState={state} />);
}

describe('StudioPage (S2)', () => {
  it('hiển thị trạng thái Đang tải (loading) kèm header điều hướng đầy đủ và khóa nút Export', () => {
    const html = renderStudio({
      ...BASE_STATE,
      status: 'loading',
      presets: [],
      activePreset: null,
      title: '',
      validParameters: {},
      draftInputs: {},
    });
    expect(html).toContain('data-testid="studio-loading-state"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('VibeStage');
    expect(html).toContain('Presets');
    expect(html).toContain('System Status');
    expect(html).toMatch(/data-testid="studio-header-export-btn"[^>]*disabled=""/);
  });

  it('hiển thị trạng thái Rỗng thân thiện người dùng kèm nút Retry và link về Kho mẫu (không lộ lệnh CLI)', () => {
    const html = renderStudio({
      ...BASE_STATE,
      status: 'empty',
      presets: [],
      activePreset: null,
      title: '',
      validParameters: {},
      draftInputs: {},
    });
    expect(html).toContain('data-testid="studio-empty-state"');
    expect(html).toContain('data-testid="studio-retry-btn"');
    expect(html).toContain('href="/"');
    expect(html).toContain('Back to Preset Gallery');
    expect(html).not.toContain('Run local D1 migrations');
  });

  it('hiển thị trạng thái Lỗi kèm role="alert", mã ERR_*, nút Retry, link Kho mẫu và giữ nguyên StudioHeader', () => {
    const html = renderStudio({
      ...BASE_STATE,
      status: 'error',
      presets: [],
      activePreset: null,
      loadError: 'ERR_INTERNAL: Catalog unavailable',
    });
    expect(html).toContain('data-testid="studio-error-state"');
    expect(html).toContain('role="alert"');
    expect(html).toContain('ERR_INTERNAL: Catalog unavailable');
    expect(html).toContain('data-testid="studio-retry-btn"');
    expect(html).toContain('Back to Preset Gallery');
    expect(html).toContain('VibeStage');
  });

  it('hiển thị trạng thái Sẵn sàng với hạn mức theo gói (3/3 Guest, 20/20 Free, 500/500 Pro), cảnh báo và khóa nút khi lỗi', () => {
    const guestHtml = renderStudio(BASE_STATE);
    expect(guestHtml).toContain('3/3 exports today');
    expect(guestHtml).toContain('data-testid="studio-preset-select"');
    expect(guestHtml).toContain('Export Image');
    expect(guestHtml).toContain('Save &amp; Publish Scene');

    const freeHtml = renderStudio({
      ...BASE_STATE,
      handoffNotice: 'ERR_PRO_PLAN_REQUIRED: Account created on Free plan.',
      sessionUser: {
        id: 'usr_free_1',
        email: 'free@vibestage.test',
        displayName: 'Free User',
        subscriptionPlan: 'free',
      },
    });
    expect(freeHtml).toContain('20/20 exports today');
    expect(freeHtml).toContain('data-testid="studio-pro-draft-warning"');

    const proHtml = renderStudio({
      ...BASE_STATE,
      sessionUser: {
        id: 'usr_pro_1',
        email: 'pro@vibestage.test',
        displayName: 'Pro User',
        subscriptionPlan: 'pro',
      },
      publishedScene: {
        id: 'scn_pro_1',
        title: 'Launch Scene',
        status: 'published',
        poster: {
          url: '/media/posters/scn_pro_1.webp',
          r2Key: 'posters/scn_pro_1.webp',
          contentHash: 'hash_1',
          width: 1080,
          height: 1350,
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    });
    expect(proHtml).toContain('500/500 exports today');
    expect(proHtml).toContain('data-testid="studio-saved-scene-card"');

    const invalidHtml = renderStudio({
      ...BASE_STATE,
      titleError: 'Scene title is required.',
    });
    expect(invalidHtml).toMatch(/data-testid="studio-open-export-btn"[^>]*disabled=""/);
    expect(invalidHtml).toMatch(/data-testid="studio-save-scene-btn"[^>]*disabled=""/);
  });
});
