import { prefetchPublicStageResponse } from '@web/shared/http/publicStagePrefetch.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PublicStageClientError } from '../application/ports/publicStagePort.js';
import { createHttpPublicStageAdapter } from './httpPublicStageAdapter.js';

function createValidRawPayload() {
  return {
    handle: 'minh-design',
    displayName: 'Minh Design',
    bio: 'Interactive 3D portfolio',
    showFooterBadge: true,
    ogPosterUrl: '/media/posters/minh-og.webp',
    blocks: [
      {
        id: 'blk-1',
        sceneId: 'scene-1',
        title: 'Glass Card',
        presetId: 'preset_3d_tilt',
        presetSlug: '3d-tilt-card',
        presetTier: 'free',
        schemaVersion: 1,
        parameters: { headline: 'Hello', tiltDepth: 0.75, interactive: true },
        allowRemix: true,
        gridSpan: '2x1',
        orderIndex: 0,
        targetUrl: 'https://github.com/minh',
        posterUrl: '/media/posters/minh-1.webp',
        posterWidth: 1080,
        posterHeight: 1350,
      },
    ],
  };
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('createHttpPublicStageAdapter (0-Zod, SPEC-008, BR-041)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('phân tích hợp lệ payload PublicStageViewDto với credentials=omit và lọc khóa prototype pollution trong parameters', async () => {
    const raw = createValidRawPayload();
    (raw.blocks[0] as { parameters: unknown }).parameters = JSON.parse(
      '{"headline":"Safe","__proto__":{"polluted":true},"constructor":"bad","prototype":"bad"}',
    );
    const fetchMock = vi.fn().mockResolvedValueOnce(jsonResponse(raw));
    vi.stubGlobal('fetch', fetchMock);

    const parsed = await createHttpPublicStageAdapter().getPublicStage('minh-design');
    expect(parsed.handle).toBe('minh-design');
    expect(parsed.blocks).toHaveLength(1);
    const params = parsed.blocks[0]!.parameters;
    expect(params.headline).toBe('Safe');
    expect(Object.prototype.hasOwnProperty.call(params, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(params, 'constructor')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(params, 'prototype')).toBe(false);
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/stage-profiles/public/minh-design', {
      method: 'GET',
      credentials: 'omit',
    });
  });

  it('ném PublicStageClientError(ERR_INTERNAL) khi payload thiếu trường hoặc sai gridSpan/presetTier/kiểu dữ liệu', async () => {
    const badSpan = createValidRawPayload();
    (badSpan.blocks[0] as { gridSpan: string }).gridSpan = '3x3';
    const badTier = createValidRawPayload();
    (badTier.blocks[0] as { presetTier: string }).presetTier = 'enterprise';
    const badHandle = createValidRawPayload();
    badHandle.handle = '';

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(badSpan))
      .mockResolvedValueOnce(jsonResponse(badTier))
      .mockResolvedValueOnce(jsonResponse(badHandle))
      .mockResolvedValueOnce(jsonResponse(null));
    vi.stubGlobal('fetch', fetchMock);

    const adapter = createHttpPublicStageAdapter();
    for (let i = 0; i < 4; i += 1) {
      await expect(adapter.getPublicStage('minh-design')).rejects.toBeInstanceOf(PublicStageClientError);
    }
  });

  it('ánh xạ đúng 404 ERR_STAGE_NOT_AVAILABLE từ error envelope và fallback khi body không phải JSON', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ error: { code: 'ERR_STAGE_NOT_AVAILABLE', message: 'Stage is unavailable' } }, 404),
      )
      .mockResolvedValueOnce(new Response('not found', { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);

    const adapter = createHttpPublicStageAdapter();
    await expect(adapter.getPublicStage('missing-handle')).rejects.toMatchObject({
      code: 'ERR_STAGE_NOT_AVAILABLE',
      status: 404,
    });
    await expect(adapter.getPublicStage('missing-2')).rejects.toMatchObject({
      code: 'ERR_STAGE_NOT_AVAILABLE',
      status: 404,
    });
  });

  it('dùng chung đúng 1 fetch khi prefetch + gọi kép kiểu StrictMode và gọi mạng mới sau khi hết micro-TTL 50ms', async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(createValidRawPayload()))
      .mockResolvedValueOnce(jsonResponse({ ...createValidRawPayload(), displayName: 'Fresh Retry' }));
    vi.stubGlobal('fetch', fetchMock);

    prefetchPublicStageResponse('minh-design');
    const adapter = createHttpPublicStageAdapter();
    const [first, second] = await Promise.all([
      adapter.getPublicStage('minh-design'),
      adapter.getPublicStage('minh-design'),
    ]);
    expect(first.handle).toBe('minh-design');
    expect(second.handle).toBe('minh-design');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(60);
    const afterRetry = await adapter.getPublicStage('minh-design');
    expect(afterRetry.displayName).toBe('Fresh Retry');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('tự hủy entry prefetch quá TTL 3000ms khi chưa được tiêu thụ để không trả dữ liệu cũ sau Unpublish', async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ ...createValidRawPayload(), handle: 'stale-stage' }))
      .mockResolvedValueOnce(
        jsonResponse({ error: { code: 'ERR_STAGE_NOT_AVAILABLE', message: 'Stage is unavailable' } }, 404),
      );
    vi.stubGlobal('fetch', fetchMock);

    prefetchPublicStageResponse('stale-stage');
    vi.advanceTimersByTime(3_100);

    await expect(createHttpPublicStageAdapter().getPublicStage('stale-stage')).rejects.toMatchObject({
      code: 'ERR_STAGE_NOT_AVAILABLE',
      status: 404,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
