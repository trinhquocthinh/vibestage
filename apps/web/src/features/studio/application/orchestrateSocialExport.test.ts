import { describe, expect, it, vi } from 'vitest';
import type { PresetCatalogItem } from '../domain/studioState.js';
import {
  executeSocialExportFlow,
  type SocialExportDependencies,
  type SocialExportExecutionInput,
  type SocialExportProgressEvent,
} from './orchestrateSocialExport.js';
import type {
  BrowserDownloadPort,
  BuildCarouselZipInput,
  SocialExportApiPort,
  SocialExportArchivePort,
  SocialSlideRendererPort,
} from './ports/socialExportPorts.js';
import { StudioApiError } from './ports/studioApiPort.js';

const WIN95_PRESET: PresetCatalogItem = {
  id: 'preset_win95_card',
  slug: 'win95-nostalgia-card',
  name: 'Win95 Nostalgia Card',
  category: 'retro-ui',
  tier: 'free',
  status: 'active',
  schemaVersion: 1,
  thumbnailUrl: null,
  parameterGroups: [
    {
      key: 'window',
      label: 'Window',
      parameters: [
        { type: 'string', key: 'windowTitle', label: 'Title', defaultValue: 'WIN95.EXE', maxLength: 32 },
        { type: 'string', key: 'dialogMessage', label: 'Dialog', defaultValue: 'Ready.', maxLength: 64 },
      ],
    },
    {
      key: 'palette',
      label: 'Palette',
      parameters: [{ type: 'color', key: 'titleBarColor', label: 'Bar', defaultValue: '#000080' }],
    },
  ],
};

const BASE_PARAMS = { windowTitle: 'WIN95.EXE', dialogMessage: 'Ready.', titleBarColor: '#000080' };

function createDeps(overrides: Partial<SocialExportDependencies> = {}) {
  const callOrder: string[] = [];
  const apiPort: SocialExportApiPort = {
    authorizeSocialExport: vi.fn(async () => {
      callOrder.push('authorize');
      return {
        exportToken: 'exp_tok_signed_123',
        expiresAt: '2026-11-30T06:00:00.000Z',
        effectiveSignature: { mode: 'platform_badge' as const, customHandle: null },
        resolutionPx: { width: 1080, height: 1350 },
        remainingDailyQuota: 5,
      };
    }),
    commitSocialExport: vi.fn(async () => {
      callOrder.push('commit');
      return { committed: true as const, idempotentReplay: false, remainingDailyQuota: 4 };
    }),
  };
  const renderer: SocialSlideRendererPort = {
    renderSocialSlide: vi.fn(async () => {
      callOrder.push('render');
      return {
        blob: new Blob(['png-bytes'], { type: 'image/png' }),
        width: 1080,
        height: 1350,
        mimeType: 'image/png' as const,
      };
    }),
  };
  const archivePort: SocialExportArchivePort = {
    buildCarouselZip: vi.fn(async ({ slides }: BuildCarouselZipInput) => {
      callOrder.push('zip');
      return {
        blob: new Blob(['PK\x03\x04zip'], { type: 'application/zip' }),
        filename: 'win95-nostalgia-card-carousel-4x5.zip',
        entryNames: slides.map((_, idx) => `slide-${String(idx + 1).padStart(2, '0')}.png`),
        byteLength: 7,
      };
    }),
    buildSingleSlideFilename: vi.fn(() => 'win95-nostalgia-card-4x5.png'),
  };
  const downloadPort: BrowserDownloadPort = {
    triggerDownload: vi.fn(() => {
      callOrder.push('download');
    }),
  };
  return {
    deps: { apiPort, renderer, archivePort, downloadPort, ...overrides },
    callOrder,
    apiPort,
    renderer,
    archivePort,
    downloadPort,
  };
}

function makeInput(overrides: Partial<SocialExportExecutionInput> = {}): SocialExportExecutionInput {
  return {
    preset: WIN95_PRESET,
    aspectRatio: '4:5',
    scale: '1x',
    baseParameters: BASE_PARAMS,
    slides: [{ headline: 'Trang 1' }, { headline: 'Trang 2', roleTag: 'P2.EXE', body: 'Chi tiết 2' }],
    ...overrides,
  };
}

describe('orchestrateSocialExport', () => {
  it('chạy đúng trình tự authorize -> render từng trang -> zip -> commit TRƯỚC download (SPEC-005, BR-025)', async () => {
    const events: SocialExportProgressEvent[] = [];
    const { deps, callOrder, apiPort, renderer, archivePort, downloadPort } = createDeps({
      onProgress: (ev) => events.push(ev),
    });
    const result = await executeSocialExportFlow(makeInput(), deps);

    expect(result).toEqual({
      ok: true,
      kind: 'carousel_zip',
      filename: 'win95-nostalgia-card-carousel-4x5.zip',
      slideCount: 2,
      remainingDailyQuota: 4,
      idempotentReplay: false,
      byteLength: 7,
    });
    expect(callOrder).toEqual(['authorize', 'render', 'render', 'zip', 'commit', 'download']);
    expect(events.map((e) => e.phase)).toEqual([
      'authorizing',
      'rendering',
      'rendering',
      'packaging',
      'committing',
    ]);
    expect(renderer.renderSocialSlide).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        width: 1080,
        height: 1350,
        signature: { mode: 'platform_badge', customHandle: null },
        slideParameters: { windowTitle: 'P2.EXE', dialogMessage: 'Trang 2', titleBarColor: '#000080' },
        body: 'Chi tiết 2',
      }),
    );
    expect(apiPort.commitSocialExport).toHaveBeenCalledWith({ exportToken: 'exp_tok_signed_123' });
    expect(archivePort.buildCarouselZip).toHaveBeenCalledTimes(1);
    expect(downloadPort.triggerDownload).toHaveBeenCalledWith(
      expect.any(Blob),
      'win95-nostalgia-card-carousel-4x5.zip',
    );
  });

  it('xuất 1 trang bỏ qua đóng gói ZIP và gọi commit trước download ảnh đơn', async () => {
    const { deps, callOrder, archivePort, downloadPort } = createDeps();
    const result = await executeSocialExportFlow(
      makeInput({ slides: [{ headline: 'Một trang duy nhất' }] }),
      deps,
    );
    expect(result.ok && result.kind).toBe('single');
    expect(callOrder).toEqual(['authorize', 'render', 'commit', 'download']);
    expect(archivePort.buildCarouselZip).not.toHaveBeenCalled();
    expect(downloadPort.triggerDownload).toHaveBeenCalledWith(
      expect.any(Blob),
      'win95-nostalgia-card-4x5.png',
    );
  });

  it('KHÔNG gọi commitSocialExport và KHÔNG gọi triggerDownload khi render hoặc ZIP lỗi (TC-048)', async () => {
    const renderFail = createDeps();
    vi.mocked(renderFail.renderer.renderSocialSlide)
      .mockResolvedValueOnce({ blob: new Blob(['ok']), width: 1080, height: 1350, mimeType: 'image/png' })
      .mockRejectedValueOnce(new Error('WebGL context lost'));
    const resRender = await executeSocialExportFlow(makeInput(), renderFail.deps);
    expect(resRender).toEqual({
      ok: false,
      aborted: false,
      errorCode: 'ERR_SOCIAL_EXPORT_FAILED',
      errorMessage: 'WebGL context lost',
    });
    expect(renderFail.apiPort.commitSocialExport).not.toHaveBeenCalled();
    expect(renderFail.downloadPort.triggerDownload).not.toHaveBeenCalled();

    const zipFail = createDeps();
    vi.mocked(zipFail.archivePort.buildCarouselZip).mockRejectedValueOnce(new Error('ZIP failed'));
    expect((await executeSocialExportFlow(makeInput(), zipFail.deps)).ok).toBe(false);
    expect(zipFail.apiPort.commitSocialExport).not.toHaveBeenCalled();
    expect(zipFail.downloadPort.triggerDownload).not.toHaveBeenCalled();
  });

  it('hủy bằng AbortSignal giữa chừng thì không commit và không download (TC-048)', async () => {
    const abortController = new AbortController();
    const { deps, apiPort, renderer, downloadPort } = createDeps({ signal: abortController.signal });
    vi.mocked(renderer.renderSocialSlide).mockImplementationOnce(async () => {
      abortController.abort();
      return { blob: new Blob(['page-1']), width: 1080, height: 1350, mimeType: 'image/png' };
    });
    const result = await executeSocialExportFlow(makeInput(), deps);
    expect(result).toEqual({
      ok: false,
      aborted: true,
      errorCode: 'ERR_EXPORT_ABORTED',
      errorMessage: 'Đã hủy tiến trình xuất ảnh.',
    });
    expect(apiPort.commitSocialExport).not.toHaveBeenCalled();
    expect(downloadPort.triggerDownload).not.toHaveBeenCalled();
  });

  it('chặn lỗi biên cục bộ, thiếu renderer và không download nếu commit thất bại', async () => {
    const tooMany = createDeps();
    const resLimit = await executeSocialExportFlow(
      makeInput({ slides: Array.from({ length: 11 }, (_, i) => ({ headline: `S${i}` })) }),
      tooMany.deps,
    );
    expect(!resLimit.ok && resLimit.errorCode).toBe('ERR_CAROUSEL_SLIDE_LIMIT');
    expect(tooMany.apiPort.authorizeSocialExport).not.toHaveBeenCalled();

    const noRenderer = createDeps({ renderer: null });
    expect((await executeSocialExportFlow(makeInput(), noRenderer.deps)).ok).toBe(false);
    expect(noRenderer.apiPort.authorizeSocialExport).not.toHaveBeenCalled();

    const commitErr = createDeps();
    vi.mocked(commitErr.apiPort.commitSocialExport).mockRejectedValueOnce(
      new StudioApiError('ERR_DAILY_QUOTA_EXCEEDED', 'Hết lượt xuất hôm nay.', 429),
    );
    expect(await executeSocialExportFlow(makeInput(), commitErr.deps)).toEqual({
      ok: false,
      aborted: false,
      errorCode: 'ERR_DAILY_QUOTA_EXCEEDED',
      errorMessage: 'Hết lượt xuất hôm nay.',
    });
    expect(commitErr.downloadPort.triggerDownload).not.toHaveBeenCalled();
  });
});
