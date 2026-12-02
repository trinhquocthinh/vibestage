import { ERROR_CODE, type PublicStageViewDto } from '@vibestage/contracts';
import { describe, expect, it, vi } from 'vitest';
import { loadPublicStageProfile, resolveSafeBlockLink } from './orchestratePublicStage.js';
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

describe('orchestratePublicStage (SPEC-008, TC-026)', () => {
  it('trả trạng thái ready khi API trả hồ sơ hợp lệ và chuẩn hóa handle về chữ thường', async () => {
    const port: PublicStageApiPort = {
      getPublicStage: vi.fn(async () => SAMPLE_PROFILE),
    };
    const state = await loadPublicStageProfile('  MINH-DESIGN ', port);
    expect(port.getPublicStage).toHaveBeenCalledWith('minh-design');
    expect(state).toEqual({ status: 'ready', profile: SAMPLE_PROFILE });
  });

  it('từ chối sớm handle rỗng/bẩn về not_found mà không gọi API, và ánh xạ lỗi 404 ERR_STAGE_NOT_AVAILABLE', async () => {
    const dirtyPort: PublicStageApiPort = {
      getPublicStage: vi.fn(async () => SAMPLE_PROFILE),
    };
    expect(await loadPublicStageProfile('', dirtyPort)).toEqual({
      status: 'not_found',
      code: ERROR_CODE.ERR_STAGE_NOT_AVAILABLE,
    });
    expect(await loadPublicStageProfile('a/b', dirtyPort)).toEqual({
      status: 'not_found',
      code: ERROR_CODE.ERR_STAGE_NOT_AVAILABLE,
    });
    expect(dirtyPort.getPublicStage).not.toHaveBeenCalled();

    const missingPort: PublicStageApiPort = {
      getPublicStage: vi.fn(async () => {
        throw new PublicStageClientError(ERROR_CODE.ERR_STAGE_NOT_AVAILABLE, 'Unavailable', 404);
      }),
    };
    expect(await loadPublicStageProfile('missing-user', missingPort)).toEqual({
      status: 'not_found',
      code: ERROR_CODE.ERR_STAGE_NOT_AVAILABLE,
    });
  });

  it('trả trạng thái error khi gặp lỗi 500 hoặc lỗi mạng tạm thời', async () => {
    const serverErrPort: PublicStageApiPort = {
      getPublicStage: vi.fn(async () => {
        throw new PublicStageClientError(ERROR_CODE.ERR_INTERNAL, 'DB unavailable', 500);
      }),
    };
    expect(await loadPublicStageProfile('minh-design', serverErrPort)).toEqual({
      status: 'error',
      message: 'ERR_INTERNAL — DB unavailable',
    });

    const netErrPort: PublicStageApiPort = {
      getPublicStage: vi.fn(async () => {
        throw new Error('Failed to fetch');
      }),
    };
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
});
