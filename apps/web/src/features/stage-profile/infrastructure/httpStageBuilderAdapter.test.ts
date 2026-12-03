import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StageProfileDto, UpsertStageProfileRequest } from '@vibestage/contracts';

const { renderStageOgImageMock } = vi.hoisted(() => ({
  renderStageOgImageMock: vi.fn(),
}));

vi.mock('@vibestage/scene-engine/canvas2d', () => ({
  renderStageOgImage: renderStageOgImageMock,
}));

import { createHttpStageBuilderAdapter } from './httpStageBuilderAdapter.js';

const SAMPLE_PAYLOAD: UpsertStageProfileRequest = {
  handle: 'minh-design',
  displayName: 'Minh Design',
  bio: null,
  hideFooterBadge: false,
  targetStatus: 'published',
  blocks: [{ sceneId: 'scn_1', gridSpan: '2x1', orderIndex: 0, targetUrl: null }],
};

const SAMPLE_PROFILE: StageProfileDto = {
  id: 'prf_1',
  ownerId: 'usr_a',
  handle: 'minh-design',
  displayName: 'Minh Design',
  bio: null,
  hideFooterBadge: false,
  ogPosterR2Key: 'og-posters/prf_1/a.webp',
  ogPosterUrl: '/media/og-posters/prf_1/a.webp',
  status: 'published',
  viewCount: 0,
  blocks: [
    {
      id: 'blk_1',
      sceneId: 'scn_1',
      gridSpan: '2x1',
      orderIndex: 0,
      targetUrl: null,
      status: 'published',
      createdAt: '2026-12-01T00:00:00.000Z',
    },
  ],
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

describe('createHttpStageBuilderAdapter (BR-041, multipart OG & giải phóng ImageBitmap)', () => {
  afterEach(() => {
    renderStageOgImageMock.mockReset();
    vi.unstubAllGlobals();
  });

  it('chặn URL ngoài và đường dẫn mã hóa /media/%2e%2e/ khi tải heroPosterUrl cho ảnh OG', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const outBlob = new Blob(['webp'], { type: 'image/webp' });
    renderStageOgImageMock.mockResolvedValue({
      blob: outBlob,
      mimeType: 'image/webp',
      width: 1200,
      height: 630,
    });

    const adapter = createHttpStageBuilderAdapter();
    for (const unsafeUrl of [
      'https://evil.example/poster.webp',
      '/media/%2e%2e/secret.png',
      '/media/poster.webp?x=1',
      '/media/poster.webp#hash',
    ]) {
      const blob = await adapter.renderOgPoster({
        displayName: 'Minh',
        handle: 'minh-design',
        showFooterBadge: true,
        heroPosterUrl: unsafeUrl,
      });
      expect(blob).toBe(outBlob);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('luôn gọi bitmap.close() trong finally kể cả khi renderStageOgImage ném lỗi', async () => {
    const closeSpy = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(new Uint8Array([1, 2, 3]), { status: 200 })),
    );
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn().mockResolvedValue({ width: 1080, height: 1350, close: closeSpy }),
    );
    renderStageOgImageMock.mockRejectedValueOnce(new Error('canvas-fail'));

    const adapter = createHttpStageBuilderAdapter();
    await expect(
      adapter.renderOgPoster({
        displayName: 'Minh',
        handle: 'minh-design',
        showFooterBadge: true,
        heroPosterUrl: '/media/posters/scn_1/p1.webp',
      }),
    ).rejects.toThrow('canvas-fail');
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it('phân nhánh multipart/form-data khi có ogPosterBlob và application/json khi lưu nháp không có blob', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify(SAMPLE_PROFILE), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(SAMPLE_PROFILE), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const adapter = createHttpStageBuilderAdapter();
    await adapter.upsertMyStageProfile(SAMPLE_PAYLOAD, new Blob(['img'], { type: 'image/webp' }));
    const firstInit = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(firstInit.body).toBeInstanceOf(FormData);
    expect((firstInit.body as FormData).get('payload')).toBe(JSON.stringify(SAMPLE_PAYLOAD));
    expect((firstInit.body as FormData).get('ogPosterBlob')).toBeInstanceOf(Blob);

    await adapter.upsertMyStageProfile({ ...SAMPLE_PAYLOAD, targetStatus: 'draft' });
    const secondInit = fetchMock.mock.calls[1]?.[1] as RequestInit;
    expect(typeof secondInit.body).toBe('string');
    expect(secondInit.headers).toEqual({ 'content-type': 'application/json' });
  });
});
