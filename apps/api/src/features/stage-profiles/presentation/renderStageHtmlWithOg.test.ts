import type { PublicStageViewDto } from '@vibestage/contracts';
import { describe, expect, it } from 'vitest';
import {
  injectStageOgIntoHtml,
  isPrefetchOrBotRequest,
  renderStageServerErrorHtml,
} from './renderStageHtmlWithOg.js';

const BASE_HTML = [
  '<!doctype html>',
  '<html lang="en">',
  '  <head>',
  '    <meta charset="UTF-8" />',
  '    <title>VibeStage — Preset-Driven Visual Scene Studio</title>',
  '  </head>',
  '  <body><div id="root"></div></body>',
  '</html>',
].join('\n');

function makeProfile(overrides: Partial<PublicStageViewDto> = {}): PublicStageViewDto {
  return {
    handle: 'minh-design',
    displayName: 'Minh Tran',
    bio: 'Interactive 3D portfolio',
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
    ...overrides,
  };
}

describe('renderStageHtmlWithOg (SPEC-008, TC-026, TC-041)', () => {
  it('bơm đủ thẻ OG, Twitter Card, preload ScenePoster và trả 200 khi hồ sơ công khai hợp lệ', () => {
    const res = injectStageOgIntoHtml(BASE_HTML, makeProfile(), 'https://vibestage.example');
    expect(res.status).toBe(200);
    expect(res.html).toContain('<title>Minh Tran (@minh-design) — VibeStage</title>');
    expect(res.html).toContain('<meta property="og:type" content="profile" />');
    expect(res.html).toContain('<meta property="og:site_name" content="VibeStage" />');
    expect(res.html).toContain(
      '<meta property="og:url" content="https://vibestage.example/stages/minh-design" />',
    );
    expect(res.html).toContain(
      '<meta property="og:image" content="https://vibestage.example/media/og-posters/prf_1/og.webp" />',
    );
    expect(res.html).toContain('<meta property="og:image:width" content="1200" />');
    expect(res.html).toContain('<meta property="og:image:height" content="630" />');
    expect(res.html).toContain('<meta name="twitter:card" content="summary_large_image" />');
    expect(res.html).toContain(
      '<meta name="twitter:image" content="https://vibestage.example/media/og-posters/prf_1/og.webp" />',
    );
    expect(res.html).toContain('<link rel="preload" as="image" href="/media/posters/scn_1/p1.webp" />');
  });

  it('fallback og:image sang blocks[0].posterUrl khi ogPosterUrl null và dùng twitter:card summary khi không có ảnh', () => {
    const fallback = injectStageOgIntoHtml(
      BASE_HTML,
      makeProfile({ ogPosterUrl: null }),
      'https://vibestage.example',
    );
    expect(fallback.html).toContain(
      '<meta property="og:image" content="https://vibestage.example/media/posters/scn_1/p1.webp" />',
    );
    expect(fallback.html).not.toContain('og:image:width');
    expect(fallback.html).toContain('<meta name="twitter:card" content="summary_large_image" />');

    const noImg = injectStageOgIntoHtml(
      BASE_HTML,
      makeProfile({
        ogPosterUrl: null,
        bio: null,
        blocks: [{ ...makeProfile().blocks[0]!, posterUrl: null, posterWidth: null, posterHeight: null }],
      }),
      'https://vibestage.example',
    );
    expect(noImg.html).toContain('<meta name="twitter:card" content="summary" />');
    expect(noImg.html).not.toContain('property="og:image"');
    expect(noImg.html).not.toContain('rel="preload"');
  });

  it('escape ký tự XSS trong displayName/bio và trả 404 HTML khi profile null', () => {
    const xss = injectStageOgIntoHtml(
      BASE_HTML,
      makeProfile({
        displayName: `Minh & 'Co'"><script>alert(1)</script>`,
        bio: 'Bio "><img src=x onerror=alert(2)>',
      }),
      'https://vibestage.example',
    );
    expect(xss.html).not.toContain('<script>');
    expect(xss.html).not.toContain('<img src=x');
    expect(xss.html).toContain('Minh &amp; &#39;Co&#39;&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;');

    const notFound = injectStageOgIntoHtml(BASE_HTML, null, 'https://vibestage.example');
    expect(notFound.status).toBe(404);
    expect(notFound.html).toContain('<title>Stage Not Available — VibeStage</title>');
    expect(notFound.html).toContain('<div id="root"></div>');

    const err500 = renderStageServerErrorHtml(BASE_HTML);
    expect(err500.status).toBe(500);
    expect(err500.html).toContain('<title>Stage Temporarily Unavailable — VibeStage</title>');
    expect(err500.html).toContain('<div id="root"></div>');
  });

  it('nhận diện prefetch và crawler bot nhưng vẫn cho Chrome, HeadlessChrome và UA rỗng tăng view', () => {
    const req = (headers: Record<string, string>) =>
      new Request('https://vibestage.example/api', { headers });
    expect(isPrefetchOrBotRequest(req({ 'Sec-Purpose': 'prefetch' }))).toBe(true);
    expect(isPrefetchOrBotRequest(req({ Purpose: 'prefetch' }))).toBe(true);
    expect(isPrefetchOrBotRequest(req({ 'X-Moz': 'prefetch' }))).toBe(true);
    expect(isPrefetchOrBotRequest(req({ 'User-Agent': 'Twitterbot/1.0' }))).toBe(true);
    expect(isPrefetchOrBotRequest(req({ 'User-Agent': 'facebookexternalhit/1.1' }))).toBe(true);
    expect(isPrefetchOrBotRequest(req({ 'User-Agent': 'Slackbot-LinkExpanding 1.0' }))).toBe(true);
    expect(isPrefetchOrBotRequest(req({ 'User-Agent': 'Mozilla/5.0 Chrome/126.0.0.0 Safari/537.36' }))).toBe(
      false,
    );
    expect(isPrefetchOrBotRequest(req({ 'User-Agent': 'Mozilla/5.0 HeadlessChrome/126.0.0.0' }))).toBe(false);
    expect(isPrefetchOrBotRequest(req({}))).toBe(false);
  });

  it('bảo toàn ký tự $&/$$, chuẩn hóa \\r\\n và chặn đường dẫn ogPosterUrl/posterUrl ngoài /media/', () => {
    const dollarAndCtl = injectStageOgIntoHtml(
      BASE_HTML,
      makeProfile({
        displayName: 'Minh $& $$ \r\n\tLive',
        bio: "Line1\r\nLine2 $'",
        ogPosterUrl: 'https://evil.example/steal.png',
        blocks: [
          {
            ...makeProfile().blocks[0]!,
            posterUrl: '/media/../secret.webp',
          },
        ],
      }),
      'https://vibestage.example',
    );
    expect(dollarAndCtl.html).toContain('<title>Minh $&amp; $$ Live (@minh-design) — VibeStage</title>');
    expect(dollarAndCtl.html).toContain('content="Line1 Line2 $&#39;"');
    expect(dollarAndCtl.html).not.toContain('property="og:image"');
    expect(dollarAndCtl.html).not.toContain('name="twitter:image"');
    expect(dollarAndCtl.html).not.toContain('rel="preload"');
    expect(dollarAndCtl.html).toContain('<meta name="twitter:card" content="summary" />');
  });
});
