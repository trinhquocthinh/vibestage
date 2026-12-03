import { ERROR_CODE, type PublicStageViewDto } from '@vibestage/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PublicStagePage } from './PublicStagePage.js';

function makeProfile(overrides: Partial<PublicStageViewDto> = {}): PublicStageViewDto {
  return {
    handle: 'minh-design',
    displayName: 'Minh Tran',
    bio: 'Interactive 3D portfolio',
    showFooterBadge: true,
    ogPosterUrl: null,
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
    ...overrides,
  };
}

describe('PublicStagePage (S5, SPEC-008, BR-031, TC-026)', () => {
  it('hiển thị ngay ảnh ScenePoster, link an toàn, Light theme mặc định và nhãn Made with VibeStage khi showFooterBadge=true', () => {
    const html = renderToStaticMarkup(
      <PublicStagePage handle="minh-design" initialState={{ status: 'ready', profile: makeProfile() }} />,
    );
    expect(html).toContain('data-theme="light"');
    expect(html).toContain('MT');
    expect(html).toContain('Minh Tran');
    expect(html).toContain('@minh-design');
    expect(html).toContain('src="/media/posters/scn_1/p1.webp"');
    expect(html).toContain('width="1200"');
    expect(html).toContain('height="675"');
    expect(html).toContain('href="https://github.com/minh"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('href="/?ref=footer"');
    expect(html).toContain('Made with VibeStage');
  });

  it('chặn posterUrl ngoài /media/ (BR-041) và targetUrl độc hại evil.com/127.0.0.1 (BR-045) khi render', () => {
    const profile = makeProfile({
      blocks: [
        {
          ...makeProfile().blocks[0]!,
          posterUrl: 'https://tracker.example/p.png',
          targetUrl: 'https://evil.com/phish',
        },
      ],
    });
    const html = renderToStaticMarkup(
      <PublicStagePage handle="minh-design" initialState={{ status: 'ready', profile }} />,
    );
    expect(html).not.toContain('tracker.example');
    expect(html).not.toContain('<img ');
    expect(html).not.toContain('evil.com');
  });

  it('ẩn nhãn Made with VibeStage khi Pro đặt showFooterBadge=false (BR-031)', () => {
    const html = renderToStaticMarkup(
      <PublicStagePage
        handle="minh-design"
        initialState={{ status: 'ready', profile: makeProfile({ showFooterBadge: false }) }}
      />,
    );
    expect(html).toContain('Minh Tran');
    expect(html).not.toContain('Made with VibeStage');
    expect(html).toContain('data-testid="public-stage-report-btn"');
    expect(html).toContain('aria-label="Report @minh-design"');
  });

  it('hiển thị màn 404 tối giản chuẩn ERR_STAGE_NOT_AVAILABLE khi not_found và màn lỗi khi error', () => {
    const notFoundHtml = renderToStaticMarkup(
      <PublicStagePage
        handle="missing"
        initialState={{ status: 'not_found', code: ERROR_CODE.ERR_STAGE_NOT_AVAILABLE }}
      />,
    );
    expect(notFoundHtml).toContain('404 · ERR_STAGE_NOT_AVAILABLE');
    expect(notFoundHtml).toContain('This stage is unavailable');
    expect(notFoundHtml).toContain('Explore VibeStage');

    const errorHtml = renderToStaticMarkup(
      <PublicStagePage
        handle="minh-design"
        initialState={{ status: 'error', message: 'Temporary network issue' }}
      />,
    );
    expect(errorHtml).toContain('Temporary network issue');
    expect(errorHtml).toContain('Try again');
  });
});
