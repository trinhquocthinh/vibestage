import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { SocialExporterState } from '../domain/socialExportPlan.js';
import type { PresetCatalogItem } from '../domain/studioState.js';
import type {
  BrowserDownloadPort,
  SocialExportApiPort,
  SocialExportArchivePort,
} from './ports/socialExportPorts.js';
import type { MountedStudioScene } from './ports/studioScenePort.js';
import { createSocialExportRunner, type UseSocialExporterOptions } from './createSocialExportRunner.js';
import { useSocialExporter } from './useSocialExporter.js';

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
        { type: 'string', key: 'headline', label: 'Headline', defaultValue: 'Builder', maxLength: 56 },
        { type: 'string', key: 'roleTag', label: 'Role', defaultValue: 'OPEN', maxLength: 32 },
      ],
    },
  ],
};

function makeOptions(overrides: Partial<UseSocialExporterOptions> = {}): {
  readonly options: UseSocialExporterOptions;
  readonly apiPort: SocialExportApiPort;
  readonly downloadPort: BrowserDownloadPort;
} {
  const apiPort: SocialExportApiPort = {
    authorizeSocialExport: vi.fn(async () => ({
      exportToken: 'tok_1',
      expiresAt: '2026-11-30T06:00:00.000Z',
      effectiveSignature: { mode: 'platform_badge' as const, customHandle: null },
      resolutionPx: { width: 1080, height: 1080 },
      remainingDailyQuota: 5,
    })),
    commitSocialExport: vi.fn(async () => ({
      committed: true as const,
      idempotentReplay: false,
      remainingDailyQuota: 4,
    })),
  };
  const archivePort: SocialExportArchivePort = {
    buildCarouselZip: vi.fn(async () => ({
      blob: new Blob(['zip'], { type: 'application/zip' }),
      filename: '3d-tilt-card-carousel-1x1.zip',
      entryNames: ['slide-01.png', 'slide-02.png'],
      byteLength: 3,
    })),
    buildSingleSlideFilename: vi.fn(() => '3d-tilt-card-1x1.png'),
  };
  const downloadPort: BrowserDownloadPort = { triggerDownload: vi.fn() };
  const sceneHandle: MountedStudioScene = {
    updateParams: vi.fn(),
    setPointerTilt: vi.fn(),
    setReducedMotion: vi.fn(),
    resize: vi.fn(),
    capturePosterBlob: vi.fn(async () => new Blob(['poster'])),
    renderSocialSlide: vi.fn(async () => ({
      blob: new Blob(['png']),
      width: 1080,
      height: 1080,
      mimeType: 'image/png' as const,
    })),
    dispose: vi.fn(),
  };

  return {
    options: {
      apiPort,
      archivePort,
      downloadPort,
      getRenderer: () => sceneHandle,
      ...overrides,
    },
    apiPort,
    downloadPort,
  };
}

function SocialExporterProbe() {
  const { options } = makeOptions();
  const exporter = useSocialExporter(options);
  return (
    <output
      data-status={exporter.state.status}
      data-exporting={String(exporter.isExporting)}
      data-start-cb={typeof exporter.startExport}
      data-cancel-cb={typeof exporter.cancelExport}
      data-reset-cb={typeof exporter.resetExporter}
    >
      {exporter.state.status}
    </output>
  );
}

describe('useSocialExporter', () => {
  it('khởi tạo trạng thái idle và cung cấp đủ callbacks cho UI', () => {
    const html = renderToStaticMarkup(<SocialExporterProbe />);
    expect(html).toContain('data-status="idle"');
    expect(html).toContain('data-exporting="false"');
    expect(html).toContain('data-start-cb="function"');
    expect(html).toContain('data-cancel-cb="function"');
    expect(html).toContain('data-reset-cb="function"');
  });

  it('khóa inFlight ngăn chạy song song hai luồng xuất và hỗ trợ hủy bằng AbortController', async () => {
    let releaseAuth: () => void = () => {};
    const { options, apiPort, downloadPort } = makeOptions();
    vi.mocked(apiPort.authorizeSocialExport).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          releaseAuth = () =>
            resolve({
              exportToken: 'tok_locked',
              expiresAt: '2026-11-30T06:00:00.000Z',
              effectiveSignature: { mode: 'platform_badge', customHandle: null },
              resolutionPx: { width: 1080, height: 1080 },
              remainingDailyQuota: 5,
            });
        }),
    );

    const states: SocialExporterState[] = [];
    let currentState: SocialExporterState | null = null;
    const runner = createSocialExportRunner(options, (updater) => {
      currentState = updater(
        currentState ?? {
          status: 'idle',
          currentSlide: 0,
          totalSlides: 0,
          remainingDailyQuota: null,
          lastExportFilename: null,
          errorCode: null,
          errorMessage: null,
        },
      );
      states.push(currentState);
    });

    const input = {
      preset: PRESET,
      aspectRatio: '1:1' as const,
      scale: '1x' as const,
      baseParameters: { headline: 'Builder', roleTag: 'OPEN' },
      slides: [{ headline: 'Page 1' }, { headline: 'Page 2' }],
    };

    const firstRun = runner.startExport(input);
    const secondRun = await runner.startExport(input);
    expect(secondRun).toBeNull();
    expect(apiPort.authorizeSocialExport).toHaveBeenCalledTimes(1);

    runner.cancelExport();
    releaseAuth();
    const firstResult = await firstRun;
    expect(firstResult?.ok).toBe(false);
    if (firstResult && !firstResult.ok) expect(firstResult.aborted).toBe(true);
    expect(apiPort.commitSocialExport).not.toHaveBeenCalled();
    expect(downloadPort.triggerDownload).not.toHaveBeenCalled();
    expect(states[states.length - 1]?.status).toBe('idle');

    const okResult = await runner.startExport(input);
    expect(okResult?.ok).toBe(true);
    expect(states[states.length - 1]?.status).toBe('succeeded');
    runner.resetExporter();
    expect(states[states.length - 1]?.status).toBe('idle');
  });
});
