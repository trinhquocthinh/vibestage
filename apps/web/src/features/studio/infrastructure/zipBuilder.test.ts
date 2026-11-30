import { unzipSync } from 'fflate';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sanitizeExportSlug } from './sanitizeExportSlug.js';
import { buildCarouselZip, buildSingleSlideFilename, triggerBrowserBlobDownload } from './zipArchiveCore.js';
import { createBrowserDownloadAdapter, createBrowserSocialExportArchiveAdapter } from './zipBuilder.js';

function makeSlideBlob(
  index: number,
  mimeType: 'image/png' | 'image/webp' = 'image/png',
): {
  readonly blob: Blob;
  readonly bytes: Uint8Array;
  readonly mimeType: 'image/png' | 'image/webp';
} {
  const bytes = new Uint8Array([
    0x89,
    0x50,
    0x4e,
    0x47,
    index,
    (index * 31) & 0xff,
    (index * 17) & 0xff,
    0x0a,
  ]);
  return { blob: new Blob([bytes], { type: mimeType }), bytes, mimeType };
}

describe('zipBuilder', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('sanitizeExportSlug lọc ký tự nguy hiểm Zip Slip và giới hạn 48 ký tự ASCII [a-z0-9-]', () => {
    expect(sanitizeExportSlug('../../evil')).toBe('evil');
    expect(sanitizeExportSlug('..\\..\\secret/path\\name')).toBe('secret-path-name');
    expect(sanitizeExportSlug('///...///')).toBe('vibestage-scene');
    expect(sanitizeExportSlug('Thẻ Kính 3D! 2026')).toBe('the-kinh-3d-2026');
    const longSlug = sanitizeExportSlug('a'.repeat(70));
    expect(longSlug.length).toBeLessThanOrEqual(48);
    expect(longSlug).toMatch(/^[a-z0-9-]+$/);
  });

  it('buildSingleSlideFilename tạo tên tệp an toàn theo tỷ lệ và định dạng ảnh', () => {
    expect(buildSingleSlideFilename('3d-tilt-card', '1:1', 'image/png')).toBe('3d-tilt-card-1x1.png');
    expect(buildSingleSlideFilename('../../evil', '4:5', 'image/webp')).toBe('evil-4x5.webp');
    expect(buildSingleSlideFilename('cube-showcase', '16:9')).toBe('cube-showcase-16x9.png');
  });

  it('buildCarouselZip đóng gói hợp lệ cho 2, 5 và 10 trang với header PKZIP và khớp từng byte (BR-024)', async () => {
    for (const count of [2, 5, 10] as const) {
      const fixtures = Array.from({ length: count }, (_, idx) => makeSlideBlob(idx + 1));
      const built = await buildCarouselZip({
        slug: '3d-tilt-card',
        aspectRatio: count === 5 ? '4:5' : '1:1',
        slides: fixtures.map(({ blob, mimeType }) => ({ blob, mimeType })),
      });

      expect(built.filename).toBe(
        count === 5 ? '3d-tilt-card-carousel-4x5.zip' : '3d-tilt-card-carousel-1x1.zip',
      );
      expect(built.blob.type).toBe('application/zip');
      expect(built.byteLength).toBe(built.blob.size);

      const raw = new Uint8Array(await built.blob.arrayBuffer());
      expect(Array.from(raw.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);

      const extracted = unzipSync(raw);
      const expectedNames = fixtures.map((_, idx) => `slide-${String(idx + 1).padStart(2, '0')}.png`);
      expect(built.entryNames).toEqual(expectedNames);
      expect(Object.keys(extracted)).toEqual(expectedNames);

      expectedNames.forEach((name, idx) => {
        expect(name.includes('/')).toBe(false);
        expect(name.includes('\\')).toBe(false);
        expect(Array.from(extracted[name] ?? [])).toEqual(Array.from(fixtures[idx]!.bytes));
      });
    }
  });

  it('buildCarouselZip hỗ trợ entry .webp và chặn biên 1/12 trang hoặc Blob rỗng', async () => {
    const webpFixtures = [makeSlideBlob(1, 'image/webp'), makeSlideBlob(2, 'image/webp')];
    const builtWebp = await buildCarouselZip({
      slug: '../../evil',
      aspectRatio: '16:9',
      slides: webpFixtures.map(({ blob, mimeType }) => ({ blob, mimeType })),
    });
    expect(builtWebp.filename).toBe('evil-carousel-16x9.zip');
    expect(builtWebp.entryNames).toEqual(['slide-01.webp', 'slide-02.webp']);

    await expect(
      buildCarouselZip({
        slug: '3d-tilt-card',
        aspectRatio: '1:1',
        slides: [makeSlideBlob(1)],
      }),
    ).rejects.toThrow(/ERR_CAROUSEL_SLIDE_LIMIT|2/);

    const twelveSlides = Array.from({ length: 12 }, (_, idx) => makeSlideBlob(idx + 1));
    await expect(
      buildCarouselZip({
        slug: '3d-tilt-card',
        aspectRatio: '1:1',
        slides: twelveSlides,
      }),
    ).rejects.toThrow(/ERR_CAROUSEL_SLIDE_LIMIT|10/);

    await expect(
      buildCarouselZip({
        slug: '3d-tilt-card',
        aspectRatio: '1:1',
        slides: [makeSlideBlob(1), { blob: new Blob([], { type: 'image/png' }), mimeType: 'image/png' }],
      }),
    ).rejects.toThrow(/rỗng|empty/i);
  });

  it('triggerBrowserBlobDownload tạo thẻ <a download rel="noopener">, kích hoạt tải và thu hồi URL', () => {
    const click = vi.fn();
    const remove = vi.fn();
    const anchor = { href: '', download: '', rel: '', style: { display: '' }, click, remove };
    const appendChild = vi.fn();
    const createElement = vi.fn(() => anchor);
    const createObjectURL = vi.fn(() => 'blob:mock-zip-url');
    const revokeObjectURL = vi.fn();

    vi.stubGlobal('document', { createElement, body: { appendChild } });
    vi.spyOn(URL, 'createObjectURL').mockImplementation(createObjectURL);
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(revokeObjectURL);

    vi.useFakeTimers();
    try {
      const blob = new Blob(['zip-bytes'], { type: 'application/zip' });
      triggerBrowserBlobDownload(blob, '3d-tilt-card-carousel-1x1.zip');

      expect(createObjectURL).toHaveBeenCalledWith(blob);
      expect(createElement).toHaveBeenCalledWith('a');
      expect(anchor.href).toBe('blob:mock-zip-url');
      expect(anchor.download).toBe('3d-tilt-card-carousel-1x1.zip');
      expect(anchor.rel).toBe('noopener');
      expect(appendChild).toHaveBeenCalledWith(anchor);
      expect(click).toHaveBeenCalledTimes(1);
      expect(remove).toHaveBeenCalledTimes(1);
      expect(revokeObjectURL).not.toHaveBeenCalled();

      vi.advanceTimersByTime(1_000);
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-zip-url');
    } finally {
      vi.useRealTimers();
    }

    const archiveAdapter = createBrowserSocialExportArchiveAdapter();
    const downloadAdapter = createBrowserDownloadAdapter();
    expect(typeof archiveAdapter.buildCarouselZip).toBe('function');
    expect(typeof archiveAdapter.buildSingleSlideFilename).toBe('function');
    expect(typeof downloadAdapter.triggerDownload).toBe('function');
  });
});
