import { describe, expect, it, vi } from 'vitest';
import type { StageProfileDto } from '@vibestage/contracts';
import { EN_ERROR_MESSAGES } from '@vibestage/contracts/i18n';
import {
  applyStageSubmitOutcome,
  computeQuotaFromPageState,
  loadStageBuilderSession,
  submitStageProfile,
  toPageStateFromLoad,
  validateHandleInline,
  type StageBuilderDraft,
} from './orchestrateStageBuilder.js';
import { StageBuilderClientError, type StageBuilderPort } from './ports/stageBuilderPort.js';

const MOCK_SCENE = {
  sceneId: 'scn_1',
  title: '3D Glass Tilt Card',
  presetId: 'preset_3d_tilt',
  status: 'published' as const,
  remixCount: 4,
  posterUrl: '/media/posters/scn_1/p1.webp',
};
const MOCK_USER = {
  id: 'usr_a',
  email: 'minh@studio.example',
  displayName: 'Minh Nguyen',
  avatarUrl: null,
  subscriptionPlan: 'free' as const,
  preferredLocale: 'en' as const,
  createdAt: '2026-12-01T00:00:00.000Z',
};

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

function makeDraft(overrides: Partial<StageBuilderDraft> = {}): StageBuilderDraft {
  return {
    handle: 'minh-design',
    displayName: 'Minh',
    bio: '',
    hideFooterBadge: false,
    blocks: [],
    ...overrides,
  };
}

function makePort(overrides: Partial<StageBuilderPort> = {}): StageBuilderPort {
  return {
    getSession: vi
      .fn()
      .mockResolvedValue({ authenticated: true, user: MOCK_USER, pendingRegistration: null }),
    getMyStageProfile: vi
      .fn()
      .mockResolvedValue({ profile: makeProfileDto(), profileViews: 18, scenes: [MOCK_SCENE] }),
    upsertMyStageProfile: vi.fn().mockResolvedValue(makeProfileDto()),
    renderOgPoster: vi.fn().mockResolvedValue(new Blob(['webp'], { type: 'image/webp' })),
    logout: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

describe('orchestrateStageBuilder (SPEC-007, SPEC-015, BR-028, BR-031, BR-045)', () => {
  it('chuyển hướng khách ẩn danh / pendingRegistration và nạp hồ sơ + scenes khi đã đăng nhập', async () => {
    const pendingReg = { provider: 'github' as const, email: 'minh@studio.example', displayName: 'Minh' };
    for (const [pendingRegistration, redirectPath] of [
      [null, '/login?next=%2Fbuilder'],
      [pendingReg, '/onboarding/terms?next=%2Fbuilder'],
    ] as const) {
      const p = makePort({
        getSession: vi.fn().mockResolvedValue({ authenticated: false, user: null, pendingRegistration }),
      });
      expect(await loadStageBuilderSession(p)).toEqual({ status: 'unauthenticated', redirectPath });
    }
    expect(await loadStageBuilderSession(makePort())).toMatchObject({
      status: 'ready',
      profileViews: 18,
      draft: { handle: 'minh-design' },
    });
    const errPort = makePort({
      getMyStageProfile: vi
        .fn()
        .mockRejectedValue(new StageBuilderClientError('ERR_INTERNAL', 'D1 unavailable', 500)),
    });
    expect(await loadStageBuilderSession(errPort)).toEqual({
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
      makeDraft({
        handle: 'Studio',
        displayName: '   ',
        bio: 'x'.repeat(281),
        blocks: [{ sceneId: 'scn_1', gridSpan: '1x1', orderIndex: 0, targetUrl: 'javascript:alert(1)' }],
      }),
      'published',
      'free',
    );
    expect(reservedRes).toMatchObject({
      ok: false,
      errors: {
        handle: expect.stringContaining('ERR_HANDLE_RESERVED_OR_TAKEN'),
        displayName: expect.any(String),
        bio: expect.any(String),
        blockTargetUrls: { scn_1: expect.stringContaining('ERR_UNSAFE_TARGET_URL') },
      },
    });

    expect(await submitStageProfile(port, makeDraft(), 'published', 'free')).toMatchObject({
      ok: false,
      errors: { blocks: expect.stringContaining('ERR_EMPTY_PUBLISHED_STAGE') },
    });
    expect(upsertSpy).not.toHaveBeenCalled();
    expect((await submitStageProfile(port, makeDraft(), 'draft', 'free')).ok).toBe(true);
    expect(upsertSpy).toHaveBeenCalledTimes(1);
  });

  it('đồng nhất thứ tự orderIndex cho ảnh OG & payload, ép free badge, xử lý lỗi renderOgPoster và lỗi API 401/409', async () => {
    const ogBlob = new Blob(['og-bytes'], { type: 'image/webp' });
    const renderOgSpy = vi.fn().mockResolvedValue(ogBlob);
    const upsertSpy = vi.fn().mockResolvedValue(makeProfileDto());
    const port = makePort({ upsertMyStageProfile: upsertSpy, renderOgPoster: renderOgSpy });

    const okResult = await submitStageProfile(
      port,
      makeDraft({
        handle: '  MINH-DESIGN  ',
        displayName: '  Minh Nguyen  ',
        bio: '  Interactive 3D  ',
        hideFooterBadge: true,
        blocks: [{ sceneId: 'scn_1', gridSpan: '2x1', orderIndex: 5, targetUrl: 'https://github.com/minh' }],
      }),
      'published',
      'free',
      [MOCK_SCENE],
    );
    expect(okResult.ok).toBe(true);
    expect(renderOgSpy).toHaveBeenCalledWith({
      displayName: 'Minh Nguyen',
      handle: 'minh-design',
      showFooterBadge: true,
      heroPosterUrl: '/media/posters/scn_1/p1.webp',
    });
    expect(upsertSpy).toHaveBeenCalledWith(
      {
        handle: 'minh-design',
        displayName: 'Minh Nguyen',
        bio: 'Interactive 3D',
        hideFooterBadge: false,
        targetStatus: 'published',
        blocks: [{ sceneId: 'scn_1', gridSpan: '2x1', orderIndex: 0, targetUrl: 'https://github.com/minh' }],
      },
      ogBlob,
    );

    renderOgSpy.mockClear();
    upsertSpy.mockClear();
    const s2 = { ...MOCK_SCENE, sceneId: 'scn_2', posterUrl: '/media/posters/scn_2/p2.webp' };
    const unsorted = makeDraft({
      handle: 'pro-user',
      displayName: 'Pro User',
      hideFooterBadge: true,
      blocks: [
        { sceneId: 'scn_2', gridSpan: '1x1', orderIndex: 5, targetUrl: '' },
        { sceneId: 'scn_1', gridSpan: '2x1', orderIndex: 1, targetUrl: '' },
      ],
    });
    await submitStageProfile(port, unsorted, 'published', 'pro', [s2, MOCK_SCENE]);
    expect(renderOgSpy).toHaveBeenCalledWith(
      expect.objectContaining({ showFooterBadge: false, heroPosterUrl: '/media/posters/scn_1/p1.webp' }),
    );
    const saved = upsertSpy.mock.calls[0]?.[0] as { blocks: { sceneId: string }[] };
    expect(saved.blocks[0]?.sceneId).toBe('scn_1');

    const failOg = makePort({ renderOgPoster: vi.fn().mockRejectedValue(new Error('og-err')) });
    const one = makeDraft({ blocks: [{ sceneId: 'scn_1', gridSpan: '1x1', orderIndex: 0, targetUrl: '' }] });
    const noOg = await submitStageProfile(failOg, one, 'published', 'free', [MOCK_SCENE], false);
    expect(noOg).toMatchObject({
      ok: false,
      errors: { form: expect.stringContaining('ERR_POSTER_REQUIRED') },
    });
    expect(failOg.upsertMyStageProfile).not.toHaveBeenCalled();
    expect((await submitStageProfile(failOg, one, 'published', 'free', [MOCK_SCENE], true)).ok).toBe(true);

    const revokedExp = {
      ok: false,
      errors: { handle: `ERR_HANDLE_REVOKED — ${EN_ERROR_MESSAGES.ERR_HANDLE_REVOKED}` },
    };
    const takenExp = {
      ok: false,
      errors: { handle: `ERR_HANDLE_RESERVED_OR_TAKEN — ${EN_ERROR_MESSAGES.ERR_HANDLE_RESERVED_OR_TAKEN}` },
    };
    const unauthExp = { ok: false, redirectPath: '/login?next=%2Fbuilder' };
    for (const [code, status, expected] of [
      ['ERR_HANDLE_REVOKED', 409, revokedExp],
      ['ERR_HANDLE_RESERVED_OR_TAKEN', 409, takenExp],
      ['ERR_UNAUTHORIZED', 401, unauthExp],
    ] as const) {
      const p = makePort({
        upsertMyStageProfile: vi.fn().mockRejectedValue(new StageBuilderClientError(code, 'Err', status)),
      });
      expect(await submitStageProfile(p, makeDraft(), 'draft', 'pro')).toMatchObject(expected);
    }

    const ready = toPageStateFromLoad(await loadStageBuilderSession(port));
    expect(ready?.kind).toBe('ready');
    expect(computeQuotaFromPageState(ready ?? { kind: 'loading' })?.activeCount).toBe(1);
    const unauth = toPageStateFromLoad({ status: 'unauthenticated', redirectPath: '/login?next=%2Fbuilder' });
    const errState = toPageStateFromLoad({ status: 'error', code: 'ERR_INTERNAL', message: 'fail' });
    expect(unauth).toBeNull();
    expect(errState?.kind).toBe('error');
    if (ready) expect(applyStageSubmitOutcome(ready, okResult).kind).toBe('ready');
  });
});
