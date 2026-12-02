import { describe, expect, it, vi } from 'vitest';
import type { StageProfileDto } from '@vibestage/contracts';
import {
  applyStageSubmitOutcome,
  computeQuotaFromPageState,
  loadStageBuilderSession,
  submitStageProfile,
  toPageStateFromLoad,
  validateHandleInline,
} from './orchestrateStageBuilder.js';
import { StageBuilderClientError, type StageBuilderPort } from './ports/stageBuilderPort.js';

function makeProfileDto(overrides: Partial<StageProfileDto> = {}): StageProfileDto {
  return {
    id: 'prf_01',
    ownerId: 'usr_a',
    handle: 'minh-design',
    displayName: 'Minh Nguyen',
    bio: 'Interactive 3D',
    hideFooterBadge: false,
    ogPosterR2Key: null,
    ogPosterUrl: null,
    status: 'published',
    viewCount: 18,
    blocks: [
      {
        id: 'blk_1',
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
    ...overrides,
  };
}

function makePort(overrides: Partial<StageBuilderPort> = {}): StageBuilderPort {
  return {
    getSession: vi.fn().mockResolvedValue({
      authenticated: true,
      user: {
        id: 'usr_a',
        email: 'minh@studio.example',
        displayName: 'Minh Nguyen',
        avatarUrl: null,
        subscriptionPlan: 'free',
        preferredLocale: 'en',
        createdAt: '2026-12-01T00:00:00.000Z',
      },
      pendingRegistration: null,
    }),
    getMyStageProfile: vi.fn().mockResolvedValue({
      profile: makeProfileDto(),
      profileViews: 18,
      scenes: [
        {
          sceneId: 'scn_1',
          title: '3D Glass Tilt Card',
          presetId: 'preset_3d_tilt',
          status: 'published',
          remixCount: 4,
          posterUrl: '/media/posters/scn_1/p1.webp',
        },
      ],
    }),
    upsertMyStageProfile: vi.fn().mockResolvedValue(makeProfileDto()),
    logout: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

describe('orchestrateStageBuilder (SPEC-007, SPEC-015, BR-028, BR-031, BR-045)', () => {
  it('chuyển hướng khách ẩn danh sang /login?next=%2Fbuilder và nạp hồ sơ + scenes khi đã đăng nhập', async () => {
    const guestPort = makePort({
      getSession: vi.fn().mockResolvedValue({
        authenticated: false,
        user: null,
        pendingRegistration: null,
      }),
    });
    expect(await loadStageBuilderSession(guestPort)).toEqual({
      status: 'unauthenticated',
      redirectPath: '/login?next=%2Fbuilder',
    });

    const authedPort = makePort();
    const loaded = await loadStageBuilderSession(authedPort);
    expect(loaded.status).toBe('ready');
    if (loaded.status === 'ready') {
      expect(loaded.profileViews).toBe(18);
      expect(loaded.draft.handle).toBe('minh-design');
      expect(loaded.scenes).toHaveLength(1);
    }

    const errorPort = makePort({
      getMyStageProfile: vi
        .fn()
        .mockRejectedValue(new StageBuilderClientError('ERR_INTERNAL', 'D1 unavailable', 500)),
    });
    expect(await loadStageBuilderSession(errorPort)).toEqual({
      status: 'error',
      code: 'ERR_INTERNAL',
      message: 'D1 unavailable',
    });
  });

  it('kiểm tra tức thì phía client: chặn handle dự trữ Studio, chặn javascript: URL và chặn publish rỗng', async () => {
    expect(validateHandleInline('Studio')).toContain('ERR_HANDLE_RESERVED_OR_TAKEN');
    expect(validateHandleInline('minh-design')).toBeNull();

    const upsertSpy = vi.fn().mockResolvedValue(makeProfileDto({ status: 'draft', blocks: [] }));
    const port = makePort({ upsertMyStageProfile: upsertSpy });

    const reservedRes = await submitStageProfile(
      port,
      {
        handle: 'Studio',
        displayName: '   ',
        bio: 'x'.repeat(281),
        hideFooterBadge: false,
        blocks: [{ sceneId: 'scn_1', gridSpan: '1x1', orderIndex: 0, targetUrl: 'javascript:alert(1)' }],
      },
      'published',
      'free',
    );
    expect(reservedRes.ok).toBe(false);
    if (!reservedRes.ok) {
      expect(reservedRes.errors.handle).toContain('ERR_HANDLE_RESERVED_OR_TAKEN');
      expect(reservedRes.errors.displayName).toBeDefined();
      expect(reservedRes.errors.bio).toBeDefined();
      expect(reservedRes.errors.blockTargetUrls?.scn_1).toContain('ERR_UNSAFE_TARGET_URL');
    }

    const emptyPublishRes = await submitStageProfile(
      port,
      { handle: 'minh-design', displayName: 'Minh', bio: '', hideFooterBadge: false, blocks: [] },
      'published',
      'free',
    );
    expect(emptyPublishRes.ok).toBe(false);
    if (!emptyPublishRes.ok) {
      expect(emptyPublishRes.errors.blocks).toContain('ERR_EMPTY_PUBLISHED_STAGE');
    }
    expect(upsertSpy).not.toHaveBeenCalled();

    // Cho phép lưu nháp với 0 khối khi handle và displayName hợp lệ.
    const emptyDraftRes = await submitStageProfile(
      port,
      { handle: 'minh-design', displayName: 'Minh', bio: '', hideFooterBadge: false, blocks: [] },
      'draft',
      'free',
    );
    expect(emptyDraftRes.ok).toBe(true);
    expect(upsertSpy).toHaveBeenCalledTimes(1);
  });

  it('gửi PUT /stage-profiles/me ép hideFooterBadge = false cho free và ánh xạ lỗi API 409/422 về đúng trường', async () => {
    const upsertSpy = vi.fn().mockResolvedValue(makeProfileDto());
    const port = makePort({ upsertMyStageProfile: upsertSpy });

    const okResult = await submitStageProfile(
      port,
      {
        handle: '  MINH-DESIGN  ',
        displayName: '  Minh Nguyen  ',
        bio: '  Interactive 3D  ',
        hideFooterBadge: true,
        blocks: [{ sceneId: 'scn_1', gridSpan: '2x1', orderIndex: 5, targetUrl: 'https://github.com/minh' }],
      },
      'published',
      'free',
    );
    expect(okResult.ok).toBe(true);
    expect(upsertSpy).toHaveBeenCalledWith({
      handle: 'minh-design',
      displayName: 'Minh Nguyen',
      bio: 'Interactive 3D',
      hideFooterBadge: false,
      targetStatus: 'published',
      blocks: [{ sceneId: 'scn_1', gridSpan: '2x1', orderIndex: 0, targetUrl: 'https://github.com/minh' }],
    });

    const conflictPort = makePort({
      upsertMyStageProfile: vi
        .fn()
        .mockRejectedValue(new StageBuilderClientError('ERR_HANDLE_REVOKED', 'Revoked', 409)),
    });
    const failedResult = await submitStageProfile(
      conflictPort,
      { handle: 'brand-x', displayName: 'Minh', bio: '', hideFooterBadge: false, blocks: [] },
      'draft',
      'pro',
    );
    expect(failedResult.ok).toBe(false);
    if (!failedResult.ok) expect(failedResult.errors.handle).toContain('ERR_HANDLE_REVOKED');

    // Kiểm chuyển đổi trạng thái trang và hạn mức khối qua toPageStateFromLoad / applyStageSubmitOutcome.
    const readyPageState = toPageStateFromLoad(await loadStageBuilderSession(port));
    expect(readyPageState?.kind).toBe('ready');
    expect(computeQuotaFromPageState(readyPageState ?? { kind: 'loading' })?.activeCount).toBe(1);
    expect(
      toPageStateFromLoad({ status: 'unauthenticated', redirectPath: '/login?next=%2Fbuilder' }),
    ).toBeNull();
    expect(toPageStateFromLoad({ status: 'error', code: 'ERR_INTERNAL', message: 'fail' })).toEqual({
      kind: 'error',
      code: 'ERR_INTERNAL',
      message: 'fail',
    });
    if (readyPageState) {
      expect(applyStageSubmitOutcome(readyPageState, okResult).kind).toBe('ready');
      expect(applyStageSubmitOutcome(readyPageState, failedResult).kind).toBe('ready');
    }
  });

  it('điều hướng pendingRegistration sang /onboarding/terms?next=%2Fbuilder khi nạp phiên', async () => {
    const pendingPort = makePort({
      getSession: vi.fn().mockResolvedValue({
        authenticated: false,
        user: null,
        pendingRegistration: { provider: 'github', email: 'minh@studio.example', displayName: 'Minh' },
      }),
    });
    expect(await loadStageBuilderSession(pendingPort)).toEqual({
      status: 'unauthenticated',
      redirectPath: '/onboarding/terms?next=%2Fbuilder',
    });
  });

  it('trả về redirectPath /login?next=%2Fbuilder khi submit nhận 401 ERR_UNAUTHORIZED', async () => {
    const expiredPort = makePort({
      upsertMyStageProfile: vi
        .fn()
        .mockRejectedValue(new StageBuilderClientError('ERR_UNAUTHORIZED', 'Expired session', 401)),
    });
    const expiredRes = await submitStageProfile(
      expiredPort,
      { handle: 'minh-design', displayName: 'Minh', bio: '', hideFooterBadge: false, blocks: [] },
      'draft',
      'free',
    );
    expect(expiredRes).toMatchObject({ ok: false, redirectPath: '/login?next=%2Fbuilder' });
  });
});
