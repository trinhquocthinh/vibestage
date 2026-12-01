import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { PresetCatalogItem } from '../../../application/orchestrateStudioActions.js';
import type { SocialExporterState } from '../../../application/useSocialExporter.js';
import { ExportModal } from './ExportModal.js';

const PRESET: PresetCatalogItem = {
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
          label: 'Headline',
          defaultValue: 'Design Engineer',
          maxLength: 56,
        },
        { type: 'string', key: 'roleTag', label: 'Role', defaultValue: 'OPEN', maxLength: 32 },
      ],
    },
  ],
};

const IDLE_STATE: SocialExporterState = {
  status: 'idle',
  currentSlide: 0,
  totalSlides: 0,
  remainingDailyQuota: 2,
  lastExportFilename: null,
  errorCode: null,
  errorMessage: null,
};

function renderModal(
  overrides: {
    readonly isOpen?: boolean;
    readonly exporterState?: SocialExporterState;
    readonly maxDailyQuota?: number;
    readonly isExporting?: boolean;
    readonly initialTab?: 'social' | 'web_code';
    readonly initialMode?: 'single' | 'carousel';
  } = {},
): string {
  return renderToStaticMarkup(
    <ExportModal
      isOpen={overrides.isOpen ?? true}
      preset={PRESET}
      baseParameters={{ headline: 'Design Engineer', roleTag: 'OPEN' }}
      exporterState={overrides.exporterState ?? IDLE_STATE}
      maxDailyQuota={overrides.maxDailyQuota}
      isExporting={overrides.isExporting ?? false}
      initialTab={overrides.initialTab}
      initialMode={overrides.initialMode}
      onStartExport={vi.fn(async () => null)}
      onCancelExport={vi.fn()}
      onResetExporter={vi.fn()}
      onClose={vi.fn()}
    />,
  );
}

describe('ExportModal (S3)', () => {
  it('không render khi đóng và render đầy đủ dialog, quota, tab Social Kit / Web Code Coming Soon khi mở', () => {
    expect(renderModal({ isOpen: false })).toBe('');

    const html = renderModal();
    expect(html).toContain('<dialog');
    expect(html).toContain('Export Launch Kit');
    expect(html).toContain('3D Glass Tilt Card');
    expect(html).toContain('2/3 exports left today');
    expect(html).toContain('Resets 00:00 UTC');
    expect(html).toContain('role="tablist"');
    expect(html).toContain('Social Kit');
    expect(html).toContain('Web Code');
    expect(html).toContain('Coming Soon');
    expect(html).toContain('Made with VibeStage');
    expect(html).not.toContain('Made with VibeS...');
    expect(html).not.toContain('Next.js + Three.js + WebGL');

    const freeHtml = renderModal({
      maxDailyQuota: 20,
      exporterState: { ...IDLE_STATE, remainingDailyQuota: 19 },
    });
    expect(freeHtml).toContain('19/20 exports left today');
  });

  it('hiển thị trạng thái Rỗng Carousel (1 trang) với nút + Add Slide (max 10) và khóa nút xuất ZIP', () => {
    const html = renderModal({ initialMode: 'carousel' });
    expect(html).toContain('data-testid="export-add-slide-btn"');
    expect(html).toContain('+ Add Slide (max 10)');
    expect(html).toContain('disabled=""');
  });

  it('hiển thị trạng thái Đang kết xuất với thanh tiến trình 2px và nhãn Rendering slide X/Y', () => {
    const html = renderModal({
      isExporting: true,
      exporterState: {
        ...IDLE_STATE,
        status: 'rendering',
        currentSlide: 2,
        totalSlides: 3,
      },
    });
    expect(html).toContain('data-testid="export-progress-bar"');
    expect(html).toContain('Rendering slide 2/3...');
  });

  it('hiển thị trạng thái Lỗi hạn mức 00:00 UTC, khóa Pro $9/mo và thông báo không trừ lượt BR-025', () => {
    const quotaHtml = renderModal({
      exporterState: {
        ...IDLE_STATE,
        status: 'error',
        remainingDailyQuota: 0,
        errorCode: 'ERR_DAILY_QUOTA_EXCEEDED',
        errorMessage: 'Daily export quota exceeded.',
      },
    });
    expect(quotaHtml).toContain('role="alert"');
    expect(quotaHtml).toContain('ERR_DAILY_QUOTA_EXCEEDED');
    expect(quotaHtml).toContain('00:00 UTC');

    const proHtml = renderModal({
      exporterState: {
        ...IDLE_STATE,
        status: 'error',
        errorCode: 'ERR_PRO_PLAN_REQUIRED',
        errorMessage: 'Upgrade required for 2x/4x scale.',
      },
    });
    expect(proHtml).toContain('ERR_PRO_PLAN_REQUIRED');
    expect(proHtml).toContain('Pro $9/mo');
    expect(proHtml).toContain('PRO presets');

    const renderErrHtml = renderModal({
      exporterState: {
        ...IDLE_STATE,
        status: 'error',
        errorCode: 'ERR_SOCIAL_EXPORT_FAILED',
        errorMessage: 'Canvas readback failed.',
      },
    });
    expect(renderErrHtml).toContain('ERR_SOCIAL_EXPORT_FAILED');
    expect(renderErrHtml).toContain('No export credit was deducted');
  });

  it('áp dụng roving tabIndex trên tablist và khóa tab không hoạt động khi isExporting', () => {
    const socialHtml = renderModal({ initialTab: 'social', isExporting: false });
    expect(socialHtml).toMatch(/aria-selected="true"[^>]*tabindex="0"[^>]*data-testid="export-tab-social"/);
    expect(socialHtml).toMatch(
      /aria-selected="false"[^>]*tabindex="-1"[^>]*data-testid="export-tab-webcode"/,
    );

    const busyHtml = renderModal({ initialTab: 'social', isExporting: true });
    expect(busyHtml).toMatch(/tabindex="0"[^>]*data-testid="export-tab-social"/);
    expect(busyHtml).not.toMatch(/disabled=""[^>]*data-testid="export-tab-social"/);
    expect(busyHtml).toMatch(/tabindex="-1"[^>]*disabled=""[^>]*data-testid="export-tab-webcode"/);

    const webCodeHtml = renderModal({ initialTab: 'web_code', isExporting: false });
    expect(webCodeHtml).toMatch(
      /aria-selected="false"[^>]*tabindex="-1"[^>]*data-testid="export-tab-social"/,
    );
    expect(webCodeHtml).toMatch(/aria-selected="true"[^>]*tabindex="0"[^>]*data-testid="export-tab-webcode"/);
  });

  it('hiển thị panel Web Code Coming Soon cho v1.1 khi chọn tab Web Code', () => {
    const html = renderModal({ initialTab: 'web_code' });
    expect(html).toContain('data-testid="export-webcode-panel"');
    expect(html).toContain('v1.1');
    expect(html).toContain('Coming Soon');
  });
});
