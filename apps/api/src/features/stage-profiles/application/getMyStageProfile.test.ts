import { describe, expect, it, vi } from 'vitest';
import { getMyStageProfile } from './getMyStageProfile.js';
import type { StageProfileRepositoryPort } from './ports/stageProfileRepositoryPort.js';

function createStubRepo(overrides: Partial<StageProfileRepositoryPort> = {}): StageProfileRepositoryPort {
  return {
    findByOwnerId: vi.fn().mockResolvedValue(null),
    findByHandle: vi.fn().mockResolvedValue(null),
    isHandleRevoked: vi.fn().mockResolvedValue(false),
    findScenesByIds: vi.fn().mockResolvedValue([]),
    listOwnerScenesWithSummary: vi.fn().mockResolvedValue([]),
    upsertProfileWithBlocks: vi.fn(),
    ...overrides,
  };
}

describe('getMyStageProfile use case (SPEC-007, SPEC-015)', () => {
  it('trả về profile = null, profileViews = 0 và danh sách scenes khi thành viên chưa tạo hồ sơ', async () => {
    const repo = createStubRepo({
      listOwnerScenesWithSummary: vi.fn().mockResolvedValue([
        {
          sceneId: 'scn_1',
          title: 'Draft Card',
          presetId: 'preset_3d_tilt',
          status: 'draft',
          remixCount: 0,
          posterR2Key: null,
        },
      ]),
    });

    const result = await getMyStageProfile(
      { actor: { userId: 'usr_a', subscriptionPlan: 'free' } },
      { stageProfileRepository: repo },
    );

    expect(result).toEqual({
      profile: null,
      profileViews: 0,
      scenes: [
        {
          sceneId: 'scn_1',
          title: 'Draft Card',
          presetId: 'preset_3d_tilt',
          status: 'draft',
          remixCount: 0,
          posterUrl: null,
        },
      ],
    });
  });

  it('trả về đầy đủ StageProfileDto, profileViews và danh sách scenes kèm posterUrl & remixCount', async () => {
    const repo = createStubRepo({
      findByOwnerId: vi.fn().mockResolvedValue({
        id: 'prf_01',
        ownerId: 'usr_a',
        handle: 'minh-design',
        displayName: 'Minh Nguyen',
        bio: '3D Creative',
        hideFooterBadge: false,
        ogPosterR2Key: 'og-posters/prf_01/abc123.webp',
        status: 'published',
        viewCount: 42,
        blocks: [
          {
            id: 'blk_1',
            profileId: 'prf_01',
            sceneId: 'scn_1',
            gridSpan: '2x1',
            orderIndex: 0,
            targetUrl: 'https://github.com/minh',
            status: 'published',
            createdAt: '2026-12-01T10:00:00.000Z',
          },
        ],
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-01T10:05:00.000Z',
      }),
      listOwnerScenesWithSummary: vi.fn().mockResolvedValue([
        {
          sceneId: 'scn_1',
          title: 'Hero Card',
          presetId: 'preset_3d_tilt',
          status: 'published',
          remixCount: 3,
          posterR2Key: 'posters/scn_1/def456.webp',
        },
      ]),
    });

    const result = await getMyStageProfile(
      { actor: { userId: 'usr_a', subscriptionPlan: 'pro' } },
      { stageProfileRepository: repo },
    );

    expect(result.profileViews).toBe(42);
    expect(result.profile?.ogPosterUrl).toBe('/media/og-posters/prf_01/abc123.webp');
    expect(result.profile?.blocks).toHaveLength(1);
    expect(result.scenes[0]).toEqual({
      sceneId: 'scn_1',
      title: 'Hero Card',
      presetId: 'preset_3d_tilt',
      status: 'published',
      remixCount: 3,
      posterUrl: '/media/posters/scn_1/def456.webp',
    });
  });
});
