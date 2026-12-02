import { describe, expect, it, vi } from 'vitest';
import type { QuotaRepositoryPort } from '@api/features/billing/application/ports/quotaRepositoryPort.js';
import type { MediaStoragePort } from '@api/features/scenes/application/ports/mediaStoragePort.js';
import { AppError, ERROR_CODE } from '@api/shared/errors/AppError.js';
import type { StageProfileRecord, StageProfileRepositoryPort } from './ports/stageProfileRepositoryPort.js';
import {
  upsertStageProfile,
  type UpsertStageProfileDeps,
  type UpsertStageProfileInput,
} from './upsertStageProfile.js';

function makeWebpBytes(seed = 1): Uint8Array {
  const bytes = new Uint8Array(32);
  bytes.set([0x52, 0x49, 0x46, 0x46, 0x18, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x58], 0);
  bytes[24] = 1199 & 0xff;
  bytes[25] = 1199 >> 8;
  bytes[27] = 629 & 0xff;
  bytes[28] = 629 >> 8;
  bytes[31] = seed;
  return bytes;
}

function createDeps(overrides: Partial<StageProfileRepositoryPort> = {}): {
  deps: UpsertStageProfileDeps;
  putObject: ReturnType<typeof vi.fn>;
  deleteObject: ReturnType<typeof vi.fn>;
  upsertProfileWithBlocks: ReturnType<typeof vi.fn>;
} {
  const putObject = vi.fn().mockResolvedValue(undefined);
  const deleteObject = vi.fn().mockResolvedValue(undefined);
  const upsertProfileWithBlocks = vi.fn().mockImplementation(async (input) => ({
    ...input,
    viewCount: 5,
    blocks: input.blocks.map((b: Record<string, unknown>) => ({ ...b, profileId: input.id })),
  }));

  const stageProfileRepository: StageProfileRepositoryPort = {
    findByOwnerId: vi.fn().mockResolvedValue(null),
    findByHandle: vi.fn().mockResolvedValue(null),
    isHandleRevoked: vi.fn().mockResolvedValue(false),
    findScenesByIds: vi
      .fn()
      .mockResolvedValue([{ id: 'scn_1', ownerId: 'usr_a', status: 'published', presetTier: 'free' }]),
    listOwnerScenesWithSummary: vi.fn().mockResolvedValue([]),
    upsertProfileWithBlocks,
    ...overrides,
  };

  const quotaRepository: QuotaRepositoryPort = {
    findByPlan: vi.fn().mockResolvedValue({
      plan: 'free',
      maxDailySocialExports: 15,
      maxActiveStageBlocks: 3,
      maxCarouselSlides: 3,
      maxUploadBytes: 5_242_880,
      maxDailyExportsPerNetwork: 30,
      updatedAt: '2026-12-01T00:00:00.000Z',
    }),
  };

  const mediaStorage: MediaStoragePort = {
    putObject,
    getObject: vi.fn().mockResolvedValue(null),
    deleteObject,
  };

  return {
    deps: {
      stageProfileRepository,
      quotaRepository,
      mediaStorage,
      now: () => new Date('2026-12-01T12:00:00.000Z'),
      generateId: () => 'prf_01',
    },
    putObject,
    deleteObject,
    upsertProfileWithBlocks,
  };
}

const BLOCK_ONE = [{ sceneId: 'scn_1', gridSpan: '1x1' as const, orderIndex: 0, targetUrl: null }];

function makeInput(overrides: Partial<UpsertStageProfileInput> = {}): UpsertStageProfileInput {
  return {
    actor: { userId: 'usr_a', subscriptionPlan: 'free' },
    handle: 'minh-design',
    displayName: 'Minh',
    targetStatus: 'published',
    blocks: BLOCK_ONE,
    ...overrides,
  };
}

function makeExistingProfile(overrides: Partial<StageProfileRecord> = {}): StageProfileRecord {
  return {
    id: 'prf_01',
    ownerId: 'usr_a',
    handle: 'minh-design',
    displayName: 'Minh',
    bio: null,
    hideFooterBadge: false,
    ogPosterR2Key: 'og-posters/prf_01/old-key.webp',
    status: 'published',
    viewCount: 12,
    blocks: [],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('upsertStageProfile use case (SPEC-007, BR-028, BR-045, BR-053)', () => {
  it('kiểm tra revoked_handles trước validateStageHandle và bỏ qua truy vấn D1 nếu handle chứa NUL/non-ASCII (SPEC-007)', async () => {
    const isHandleRevoked = vi.fn().mockResolvedValue(true);
    const { deps } = createDeps({ isHandleRevoked });

    await expect(
      upsertStageProfile(makeInput({ handle: 'Studio', targetStatus: 'draft', blocks: [] }), deps),
    ).rejects.toMatchObject({ code: ERROR_CODE.ERR_HANDLE_REVOKED, httpStatus: 409 });
    expect(isHandleRevoked).toHaveBeenCalledWith('studio');

    isHandleRevoked.mockClear();
    for (const nonAsciiHandle of ['minh\u0000x', '\u212aevin']) {
      await expect(
        upsertStageProfile(makeInput({ handle: nonAsciiHandle, targetStatus: 'draft', blocks: [] }), deps),
      ).rejects.toMatchObject({ code: ERROR_CODE.ERR_HANDLE_RESERVED_OR_TAKEN, httpStatus: 409 });
    }
    expect(isHandleRevoked).not.toHaveBeenCalled();
  });

  it('TC-021 & TC-023: từ chối handle dự trữ/đã có chủ (409), giữ handle chính chủ và chặn URL không an toàn (422)', async () => {
    const { deps } = createDeps({
      findByHandle: vi.fn().mockResolvedValue({ id: 'prf_other', ownerId: 'usr_b', handle: 'taken-one' }),
    });
    await expect(
      upsertStageProfile(makeInput({ handle: 'taken-one', targetStatus: 'draft', blocks: [] }), deps),
    ).rejects.toMatchObject({ code: ERROR_CODE.ERR_HANDLE_RESERVED_OR_TAKEN, httpStatus: 409 });

    const ownHandleDeps = createDeps({
      findByHandle: vi.fn().mockResolvedValue({ id: 'prf_01', ownerId: 'usr_a', handle: 'minh-design' }),
    });
    const ownSaved = await upsertStageProfile(
      makeInput({
        handle: 'MINH-DESIGN',
        blocks: [{ sceneId: 'scn_1', gridSpan: '2x1', orderIndex: 0, targetUrl: 'https://github.com/minh' }],
        ogPosterBytes: makeWebpBytes(3),
      }),
      ownHandleDeps.deps,
    );
    expect(ownSaved.handle).toBe('minh-design');

    await expect(
      upsertStageProfile(
        makeInput({
          blocks: [{ sceneId: 'scn_1', gridSpan: '1x1', orderIndex: 0, targetUrl: 'javascript:alert(1)' }],
        }),
        ownHandleDeps.deps,
      ),
    ).rejects.toMatchObject({ code: ERROR_CODE.ERR_UNSAFE_TARGET_URL, httpStatus: 422 });
  });

  it('tải ảnh OG lên R2, xóa khóa cũ khi cập nhật thành công và rollback R2 khi lỗi DB hoặc race UNIQUE handle', async () => {
    const existing = makeExistingProfile();
    const okRun = createDeps({ findByOwnerId: vi.fn().mockResolvedValue(existing) });
    const updated = await upsertStageProfile(
      makeInput({ displayName: 'Minh Updated', ogPosterBytes: makeWebpBytes(7) }),
      okRun.deps,
    );
    expect(okRun.putObject).toHaveBeenCalledTimes(1);
    expect(updated.ogPosterR2Key).toMatch(/^og-posters\/prf_01\/[a-f0-9]{16}\.webp$/);
    expect(updated.ogPosterUrl).toBe(`/media/${updated.ogPosterR2Key}`);
    expect(okRun.deleteObject).toHaveBeenCalledWith('og-posters/prf_01/old-key.webp');

    for (const [col, expectedCode] of [
      ['stage_profiles.handle', ERROR_CODE.ERR_HANDLE_RESERVED_OR_TAKEN],
      ['stage_profiles.owner_id', ERROR_CODE.ERR_BAD_REQUEST],
    ] as const) {
      const err = new Error('Failed query', {
        cause: new Error(`D1_ERROR: UNIQUE constraint failed: ${col}: SQLITE_CONSTRAINT`),
      });
      const raceRun = createDeps({
        findByOwnerId: vi.fn().mockResolvedValue(col.includes('handle') ? existing : null),
        upsertProfileWithBlocks: vi.fn().mockRejectedValue(err),
      });
      await expect(
        upsertStageProfile(
          makeInput({
            handle: col.includes('handle') ? 'new-handle' : 'first-stage',
            ogPosterBytes: makeWebpBytes(9),
          }),
          raceRun.deps,
        ),
      ).rejects.toSatisfy(
        (e: unknown) => e instanceof AppError && e.code === expectedCode && e.httpStatus === 409,
      );
      expect(raceRun.deleteObject).toHaveBeenCalledWith(
        (raceRun.putObject.mock.calls[0]?.[0] as { key: string }).key,
      );
    }
  });

  it('siết 422 ERR_POSTER_REQUIRED khi publish lần đầu thiếu ogPosterBytes nhưng cho giữ ogPosterR2Key cũ khi cập nhật', async () => {
    const firstPublish = createDeps();
    await expect(
      upsertStageProfile(makeInput({ handle: 'no-poster-yet' }), firstPublish.deps),
    ).rejects.toMatchObject({ code: ERROR_CODE.ERR_POSTER_REQUIRED, httpStatus: 422 });
    expect(firstPublish.putObject).not.toHaveBeenCalled();
    expect(firstPublish.upsertProfileWithBlocks).not.toHaveBeenCalled();

    const keepOldRun = createDeps({
      findByOwnerId: vi
        .fn()
        .mockResolvedValue(
          makeExistingProfile({ handle: 'has-og-already', ogPosterR2Key: 'og-posters/prf_01/existing.webp' }),
        ),
    });
    const kept = await upsertStageProfile(
      makeInput({ handle: 'has-og-already', displayName: 'Minh Kept' }),
      keepOldRun.deps,
    );
    expect(kept.ogPosterR2Key).toBe('og-posters/prf_01/existing.webp');
    expect(keepOldRun.putObject).not.toHaveBeenCalled();
  });
});
