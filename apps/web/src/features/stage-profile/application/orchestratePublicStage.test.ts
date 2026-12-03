import { ERROR_CODE, type PublicStageViewDto, type RemixPublicSceneResponse } from '@vibestage/contracts';
import { describe, expect, it, vi } from 'vitest';
import {
  claimRemixResumeOnce,
  consumeRemixResumeIntent,
  extractPendingRemixSceneId,
  loadPublicStageProfile,
  releaseRemixResumeClaim,
  remixPublicStageScene,
  resolveSafeBlockLink,
  saveRemixResumeIntent,
} from './orchestratePublicStage.js';
import { PublicStageClientError, type PublicStageApiPort } from './ports/publicStagePort.js';

const SAMPLE_PROFILE: PublicStageViewDto = {
  handle: 'minh-design',
  displayName: 'Minh Tran',
  bio: 'Creative technologist',
  showFooterBadge: true,
  ogPosterUrl: '/media/og-posters/prf_1/og.webp',
  blocks: [
    {
      id: 'blk_1',
      sceneId: 'scn_1',
      title: '3D Glass Tilt Card',
      presetId: 'preset_3d_tilt',
      presetSlug: '3d-tilt-card',
      presetTier: 'free',
      schemaVersion: 1,
      parameters: { headline: 'Hello' },
      allowRemix: true,
      gridSpan: '2x1',
      orderIndex: 0,
      targetUrl: 'https://github.com/minh',
      posterUrl: '/media/posters/scn_1/p1.webp',
      posterWidth: 1200,
      posterHeight: 675,
    },
  ],
};

function makePort(overrides: Partial<PublicStageApiPort> = {}): PublicStageApiPort {
  return {
    getPublicStage: vi.fn(async () => SAMPLE_PROFILE),
    remixPublicScene: vi.fn(async (): Promise<RemixPublicSceneResponse> => ({
      remixedSceneDraft: {
        id: 'scn_new_99',
        presetId: 'preset_3d_tilt',
        presetSlug: '3d-tilt-card',
        presetTier: 'free',
        schemaVersion: 1,
        title: '3D Glass Tilt Card',
        parameters: { headline: 'Default', accentColor: '#00DDAA' },
        status: 'draft',
      },
      requiresProToSave: false,
    })),
    ...overrides,
  };
}

describe('orchestratePublicStage (SPEC-008, SPEC-009, TC-026..TC-029, TC-059)', () => {
  it('trả trạng thái ready khi API trả hồ sơ hợp lệ, từ chối handle bẩn và ánh xạ 404/500/lỗi mạng', async () => {
    const port = makePort();
    expect(await loadPublicStageProfile('  MINH-DESIGN ', port)).toEqual({
      status: 'ready',
      profile: SAMPLE_PROFILE,
    });
    expect(port.getPublicStage).toHaveBeenCalledWith('minh-design');

    const dirtyPort = makePort();
    expect(await loadPublicStageProfile('', dirtyPort)).toEqual({
      status: 'not_found',
      code: ERROR_CODE.ERR_STAGE_NOT_AVAILABLE,
    });
    expect(await loadPublicStageProfile('a/b', dirtyPort)).toEqual({
      status: 'not_found',
      code: ERROR_CODE.ERR_STAGE_NOT_AVAILABLE,
    });
    expect(dirtyPort.getPublicStage).not.toHaveBeenCalled();

    const missingPort = makePort({
      getPublicStage: vi.fn(async () => {
        throw new PublicStageClientError(ERROR_CODE.ERR_STAGE_NOT_AVAILABLE, 'Unavailable', 404);
      }),
    });
    expect(await loadPublicStageProfile('missing-user', missingPort)).toEqual({
      status: 'not_found',
      code: ERROR_CODE.ERR_STAGE_NOT_AVAILABLE,
    });

    const serverErrPort = makePort({
      getPublicStage: vi.fn(async () => {
        throw new PublicStageClientError(ERROR_CODE.ERR_INTERNAL, 'DB unavailable', 500);
      }),
    });
    expect(await loadPublicStageProfile('minh-design', serverErrPort)).toEqual({
      status: 'error',
      message: 'ERR_INTERNAL — DB unavailable',
    });

    const netErrPort = makePort({
      getPublicStage: vi.fn(async () => {
        throw new Error('Failed to fetch');
      }),
    });
    expect(await loadPublicStageProfile('minh-design', netErrPort)).toEqual({
      status: 'error',
      message: 'Unable to load this stage right now. Please try again.',
    });
  });

  it('resolveSafeBlockLink chặn domain độc hại, IP nội bộ và mailto chèn header qua validateSafeUrl (BR-045)', () => {
    expect(resolveSafeBlockLink('https://github.com/minh')).toEqual({
      href: 'https://github.com/minh',
      label: 'github.com/minh',
      external: true,
    });
    expect(resolveSafeBlockLink('mailto:hello@minh.design')).toEqual({
      href: 'mailto:hello@minh.design',
      label: 'hello@minh.design',
      external: false,
    });
    for (const bad of [
      'https://evil.com/phish',
      'https://sub.phishing.com/x',
      'https://127.0.0.1/admin',
      'https://169.254.169.254/latest',
      'mailto:a@b.com?bcc=x&body=%0d%0a',
    ]) {
      expect(resolveSafeBlockLink(bad)).toBeNull();
    }
  });

  it('remixPublicStageScene: điều hướng /scenes/:id (201), ghi handoff + /studio/:slug (200 Pro), /login?next=...&ref=remix (401) và trả lỗi (403/404)', async () => {
    const okOutcome = await remixPublicStageScene({
      handle: 'minh-design',
      sceneId: 'scn_1',
      port: makePort(),
    });
    expect(okOutcome).toEqual({
      status: 'navigate',
      targetPath: '/scenes/scn_new_99',
      completed: true,
    });

    const writeHandoff = vi.fn(async () => undefined);
    const proPort = makePort({
      remixPublicScene: vi.fn(async () => ({
        remixedSceneDraft: {
          id: null,
          presetId: 'preset_cube_showcase',
          presetSlug: '3d-cube-showcase',
          presetTier: 'pro' as const,
          schemaVersion: 1,
          title: 'Interactive 3D Cube Showcase',
          parameters: { accentColor: '#3366FF' },
          status: 'draft' as const,
        },
        requiresProToSave: true,
      })),
    });
    const proOutcome = await remixPublicStageScene({
      handle: 'minh-design',
      sceneId: 'scn_pro_1',
      port: proPort,
      writeProPreviewHandoff: writeHandoff,
    });
    expect(writeHandoff).toHaveBeenCalledTimes(1);
    expect(proOutcome).toEqual({
      status: 'navigate',
      targetPath: '/studio/3d-cube-showcase',
      completed: true,
    });

    const guestPort = makePort({
      remixPublicScene: vi.fn(async () => {
        throw new PublicStageClientError(ERROR_CODE.ERR_UNAUTHORIZED, 'Login required', 401);
      }),
    });
    expect(await remixPublicStageScene({ handle: 'minh-design', sceneId: 'scn_1', port: guestPort })).toEqual(
      {
        status: 'redirect_login',
        targetPath: '/login?next=%2Fstages%2Fminh-design%3Fremix%3Dscn_1&ref=remix',
      },
    );

    const disabledPort = makePort({
      remixPublicScene: vi.fn(async () => {
        throw new PublicStageClientError(ERROR_CODE.ERR_REMIX_DISABLED, 'Creator disabled remix', 403);
      }),
    });
    expect(
      await remixPublicStageScene({ handle: 'minh-design', sceneId: 'scn_locked', port: disabledPort }),
    ).toEqual({
      status: 'error',
      code: ERROR_CODE.ERR_REMIX_DISABLED,
      message: 'Creator disabled remix',
    });
  });

  it('extractPendingRemixSceneId lọc chặt ID hợp lệ và claimRemixResumeOnce chống gọi kép StrictMode', () => {
    expect(extractPendingRemixSceneId('?remix=scn_abc-123')).toBe('scn_abc-123');
    expect(extractPendingRemixSceneId('?foo=1&remix=scn_42')).toBe('scn_42');
    expect(extractPendingRemixSceneId('')).toBeNull();
    expect(extractPendingRemixSceneId('?remix=bad/path')).toBeNull();
    expect(extractPendingRemixSceneId(`?remix=${'a'.repeat(129)}`)).toBeNull();

    expect(claimRemixResumeOnce('minh-design', 'scn_1', 1000)).toBe(true);
    expect(claimRemixResumeOnce('minh-design', 'scn_1', 1500)).toBe(false);
    expect(claimRemixResumeOnce('minh-design', 'scn_1', 5000)).toBe(true);
    releaseRemixResumeClaim('minh-design', 'scn_1');
    expect(claimRemixResumeOnce('minh-design', 'scn_1', 5100)).toBe(true);

    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      sessionStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
    });
    try {
      saveRemixResumeIntent('minh-design', 'scn_1', 10_000);
      expect(consumeRemixResumeIntent('minh-design', 'scn_other', 10_500)).toBe(false);
      saveRemixResumeIntent('minh-design', 'scn_1', 10_000);
      expect(consumeRemixResumeIntent('MINH-DESIGN', 'scn_1', 11_000)).toBe(true);
      expect(consumeRemixResumeIntent('minh-design', 'scn_1', 11_100)).toBe(false);
      saveRemixResumeIntent('minh-design', 'scn_1', 10_000);
      expect(consumeRemixResumeIntent('minh-design', 'scn_1', 10_000 + 11 * 60 * 1000)).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
