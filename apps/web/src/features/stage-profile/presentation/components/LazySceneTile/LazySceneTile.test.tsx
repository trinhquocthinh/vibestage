import type { PublicStageBlockDto } from '@vibestage/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { PublicStageWebGLPort } from '../../../application/ports/publicStagePort.js';
import { LazySceneTile } from './LazySceneTile.js';

const NOOP_WEBGL_PORT: PublicStageWebGLPort = {
  mountTile: async () => null,
  disposeAll: () => undefined,
};

function makeBlock(overrides: Partial<PublicStageBlockDto> = {}): PublicStageBlockDto {
  return {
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
    ...overrides,
  };
}

describe('LazySceneTile (SPEC-008, BR-030, BR-041)', () => {
  it('render tức thì ScenePoster nội bộ an toàn không gắn canvas khi chưa active và hỗ trợ fetchPriority/lazy đúng vị trí', () => {
    const heroHtml = renderToStaticMarkup(
      <LazySceneTile
        block={makeBlock()}
        isHero
        isActive={false}
        prefersReducedMotion={false}
        webglPort={NOOP_WEBGL_PORT}
        onTileRef={() => undefined}
        onPrefer={() => undefined}
        onContextLost={() => undefined}
      />,
    );
    expect(heroHtml).toContain('src="/media/posters/scn_1/p1.webp"');
    expect(heroHtml).toContain('width="1200"');
    expect(heroHtml).toContain('height="675"');
    expect(heroHtml).toContain('fetchPriority="high"');
    expect(heroHtml).not.toContain('loading="lazy"');
    expect(heroHtml).not.toContain('<canvas');
    expect(heroHtml).not.toContain('LIVE 3D');
    expect(heroHtml).toContain('href="https://github.com/minh"');
    expect(heroHtml).toContain('rel="noopener noreferrer"');

    const secondaryHtml = renderToStaticMarkup(
      <LazySceneTile
        block={makeBlock({ id: 'blk_2', sceneId: 'scn_2', gridSpan: '1x1' })}
        isHero={false}
        isActive={false}
        prefersReducedMotion={false}
        webglPort={NOOP_WEBGL_PORT}
        onTileRef={() => undefined}
        onPrefer={() => undefined}
        onContextLost={() => undefined}
      />,
    );
    expect(secondaryHtml).toContain('loading="lazy"');
  });

  it('lọc bỏ posterUrl ngoài /media/ (BR-041) và targetUrl độc hại evil.com (BR-045)', () => {
    const html = renderToStaticMarkup(
      <LazySceneTile
        block={makeBlock({
          posterUrl: 'https://tracker.example/p.png',
          targetUrl: 'https://evil.com/phish',
        })}
        isHero={false}
        isActive={false}
        prefersReducedMotion
        webglPort={NOOP_WEBGL_PORT}
        onTileRef={() => undefined}
        onPrefer={() => undefined}
        onContextLost={() => undefined}
      />,
    );
    expect(html).not.toContain('tracker.example');
    expect(html).not.toContain('<img ');
    expect(html).not.toContain('evil.com');
  });
});
