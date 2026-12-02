import { expect, test, type Page } from '@playwright/test';
import type { PublicStageViewDto } from '@vibestage/contracts';

const TINY_PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

interface StageGlStats {
  active: number;
  max: number;
  created: number;
}

interface StageWindow extends Window {
  __stageGl?: StageGlStats;
}

function makeBlock(
  index: number,
  presetId: string,
  presetSlug: string,
  title: string,
  gridSpan: '1x1' | '2x1' | '2x2',
  targetUrl: string | null,
  parameters: Record<string, string>,
): PublicStageViewDto['blocks'][number] {
  return {
    id: `blk-${index + 1}`,
    sceneId: `scene-${index + 1}`,
    presetId,
    presetSlug,
    presetTier: 'free',
    schemaVersion: 1,
    title,
    allowRemix: true,
    gridSpan,
    orderIndex: index,
    targetUrl,
    posterUrl: `/media/posters/minh-${index + 1}.png`,
    posterWidth: 1080,
    posterHeight: index === 0 ? 1350 : 1080,
    parameters,
  };
}

function buildPublicStagePayload(
  handle: string,
  displayName: string,
  showFooterBadge: boolean,
): PublicStageViewDto {
  return {
    handle,
    displayName,
    bio: 'Interactive 3D cards & motion studio.',
    showFooterBadge,
    ogPosterUrl: `/media/posters/${handle}-og.png`,
    blocks: [
      makeBlock(0, 'preset_3d_tilt', '3d-tilt-card', 'Glass Card', '2x1', 'https://github.com/minh', {
        title: 'Glass Card',
        subtitle: 'Interactive 3D',
      }),
      makeBlock(1, 'preset_glitch_type', 'glitch-type', 'Glitch Poster', '1x1', 'mailto:hello@minh.design', {
        headline: 'VIBE',
      }),
      makeBlock(2, 'preset_polaroid_film', 'polaroid-film', 'Polaroid Reel', '2x2', null, {
        caption: 'Studio 2026',
      }),
    ],
  };
}

function attachStageGlSpy(): void {
  const stats: StageGlStats = { active: 0, max: 0, created: 0 };
  const tracked = new WeakSet<HTMLCanvasElement>();
  (window as StageWindow).__stageGl = stats;

  const baseGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function interceptContext(
    this: HTMLCanvasElement,
    kind: string,
    attrs?: unknown,
  ) {
    const res = baseGetContext.call(this, kind as '2d', attrs as CanvasRenderingContext2DSettings);
    if ((kind === 'webgl' || kind === 'webgl2') && res && !tracked.has(this)) {
      tracked.add(this);
      stats.created += 1;
      stats.active += 1;
      if (stats.active > stats.max) stats.max = stats.active;
      this.addEventListener('webglcontextlost', () => {
        if (tracked.delete(this)) stats.active = Math.max(0, stats.active - 1);
      });
    }
    return res;
  } as typeof HTMLCanvasElement.prototype.getContext;
}

async function waitRaf(page: Page): Promise<void> {
  await page.evaluate(
    () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
  );
}

async function readStageGlStats(page: Page): Promise<StageGlStats> {
  return page.evaluate(() => (window as StageWindow).__stageGl ?? { active: 0, max: 0, created: 0 });
}

async function setupPublicStageMocks(page: Page) {
  const externalRequests: string[] = [];
  const heavyScripts: string[] = [];

  await page.addInitScript(attachStageGlSpy);
  page.on('request', (req) => {
    const url = req.url();
    const local =
      url.startsWith('http://127.0.0.1:') ||
      url.startsWith('http://localhost:') ||
      url.startsWith('data:') ||
      url.startsWith('blob:');
    if (!local) externalRequests.push(url);
  });
  page.on('response', (res) => {
    const url = res.url();
    if (!url.endsWith('.js')) return;
    const size = Number(res.headers()['content-length'] ?? '0');
    if (size > 250_000 || /three|scene-engine/i.test(url)) heavyScripts.push(url);
  });

  await page.route('**/media/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: TINY_PNG_BYTES }),
  );
  await page.route('**/api/v1/stage-profiles/public/minh-design', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(buildPublicStagePayload('minh-design', 'Minh Design', true)),
    }),
  );
  await page.route('**/api/v1/stage-profiles/public/pro-creator', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(buildPublicStagePayload('pro-creator', 'Pro Creator', false)),
    }),
  );
  await page.route('**/api/v1/stage-profiles/public/missing-handle', (route) =>
    route.fulfill({
      status: 404,
      contentType: 'application/json',
      body: JSON.stringify({
        error: { code: 'ERR_STAGE_NOT_AVAILABLE', message: 'Stage is unavailable' },
      }),
    }),
  );

  return { externalRequests, heavyScripts };
}

test('TC-024: trang công khai trên di động hiển thị ngay 3 ScenePoster, giữ active WebGL <= 1 và 0 request ngoài', async ({
  page,
}) => {
  const { externalRequests } = await setupPublicStageMocks(page);

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 360, height: 800 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto('/stages/minh-design');
    await expect(page.getByTestId('public-stage-page')).toBeVisible();
    await expect(page.getByTestId('public-stage-footer-badge')).toBeVisible();

    const posters = page.locator('[data-testid^="public-stage-block-"] img.vs-pub-poster');
    await expect(posters).toHaveCount(3);
    for (let i = 0; i < 3; i += 1) {
      await expect(posters.nth(i)).toBeVisible();
    }

    for (const sceneId of ['scene-2', 'scene-3']) {
      await page.getByTestId(`public-stage-block-${sceneId}`).scrollIntoViewIfNeeded();
      await waitRaf(page);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await waitRaf(page);
    await expect(page.getByTestId('public-stage-live-scene-1')).toBeVisible({ timeout: 10000 });

    const stats = await readStageGlStats(page);
    expect(stats.max).toBeLessThanOrEqual(1);
    expect(stats.created).toBeGreaterThanOrEqual(1);
    expect(externalRequests).toEqual([]);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    for (const tid of ['public-stage-theme-light', 'public-stage-theme-dark', 'public-stage-link-scene-1']) {
      const box = await page.getByTestId(tid).boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
  }
});

test('TC-025: khi bật prefers-reduced-motion: reduce thì tạo 0 WebGL context và không nạp chunk three', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  const { externalRequests, heavyScripts } = await setupPublicStageMocks(page);

  await page.goto('/stages/minh-design');
  await expect(page.getByTestId('public-stage-page')).toBeVisible();

  for (const sceneId of ['scene-1', 'scene-2', 'scene-3']) {
    const tile = page.getByTestId(`public-stage-block-${sceneId}`);
    await tile.scrollIntoViewIfNeeded();
    await expect(tile.locator('img.vs-pub-poster')).toBeVisible();
    await waitRaf(page);
  }

  const stats = await readStageGlStats(page);
  expect(stats.created).toBe(0);
  expect(stats.max).toBe(0);
  await expect(page.locator('canvas')).toHaveCount(0);
  expect(externalRequests).toEqual([]);
  expect(heavyScripts).toEqual([]);
});

test('S5 công khai xử lý 404 ERR_STAGE_NOT_AVAILABLE, đổi Light/Dark và ẩn badge cho tài khoản Pro', async ({
  page,
}) => {
  await setupPublicStageMocks(page);

  await page.goto('/stages/missing-handle');
  await expect(page.getByTestId('public-stage-not-found')).toBeVisible();
  await expect(page.getByText('This stage is unavailable')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Explore VibeStage' })).toBeVisible();

  await page.goto('/stages/minh-design');
  const root = page.getByTestId('public-stage-page');
  await expect(root).toHaveCSS('background-color', 'rgb(250, 250, 250)');
  await page.getByTestId('public-stage-theme-dark').click();
  await expect(root).toHaveCSS('background-color', 'rgb(9, 9, 11)');

  await page.goto('/stages/pro-creator');
  await expect(page.getByTestId('public-stage-page')).toBeVisible();
  await expect(page.getByTestId('public-stage-footer-badge')).toHaveCount(0);
});
