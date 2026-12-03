import { expect, test, type Browser, type Page } from '@playwright/test';
import { BATCH1_SCENE_PRESETS } from '@vibestage/scene-engine';

const X_IOS_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Twitter for iPhone';
const ZALO_ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 13; Pixel 6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 Zalo/24.02.01';
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
  'base64',
);
const TS = '2026-12-01T10:00:00.000Z';
const MOCK_USER = {
  id: 'usr_mob',
  email: 'mob@studio.example',
  displayName: 'Minh Tran',
  avatarUrl: null,
  subscriptionPlan: 'free',
  preferredLocale: 'en',
  createdAt: TS,
};
const MOCK_PRESETS = {
  items: BATCH1_SCENE_PRESETS.map(({ nameEn, ...rest }) => ({ ...rest, name: nameEn, thumbnailUrl: null })),
};
const MOCK_ME_JSON =
  '{"profile":{"id":"prf_mob_1","ownerId":"usr_mob","handle":"mob-minh","displayName":"Minh Mobile","bio":"Responsive 3D showcase.","hideFooterBadge":false,"ogPosterR2Key":null,"ogPosterUrl":null,"status":"published","viewCount":33,"blocks":[{"id":"blk_1","sceneId":"scn_tilt","gridSpan":"2x1","orderIndex":0,"targetUrl":"https://github.com/minh","status":"published","createdAt":"2026-12-01T10:00:00.000Z"}],"createdAt":"2026-12-01T10:00:00.000Z","updatedAt":"2026-12-01T10:00:00.000Z"},"profileViews":33,"scenes":[{"sceneId":"scn_tilt","title":"3D Glass Tilt Card","presetId":"preset_3d_tilt","status":"published","remixCount":6,"posterUrl":"/media/posters/scn_tilt.webp"}]}';
const MOCK_PUBLIC_JSON =
  '{"handle":"mob-minh","displayName":"Minh Mobile","bio":"Responsive 3D showcase across every device.","showFooterBadge":true,"ogPosterUrl":null,"blocks":[{"id":"blk_1","sceneId":"scn_tilt","title":"3D Glass Tilt Card","presetId":"preset_3d_tilt","presetSlug":"3d-tilt-card","presetTier":"free","schemaVersion":1,"parameters":{"headline":"Hello"},"allowRemix":true,"gridSpan":"2x1","orderIndex":0,"targetUrl":"https://github.com/minh","posterUrl":"/media/posters/scn_tilt.webp","posterWidth":1080,"posterHeight":1080},{"id":"blk_2","sceneId":"scn_glitch","title":"Cyber Glitch Hero","presetId":"preset_glitch_type","presetSlug":"glitch-type-poster","presetTier":"free","schemaVersion":1,"parameters":{"headline":"Glitch"},"allowRemix":true,"gridSpan":"1x1","orderIndex":1,"targetUrl":null,"posterUrl":"/media/posters/scn_glitch.webp","posterWidth":1080,"posterHeight":1080}]}';
const jsonBody = (body: string) => ({ status: 200, contentType: 'application/json', body });

async function mockAllAppRoutes(
  page: Page,
  sessionRef: { authenticated: boolean } | boolean = true,
): Promise<void> {
  const isAuth = () => (typeof sessionRef === 'boolean' ? sessionRef : sessionRef.authenticated);
  await page.route('**/media/**', (r) =>
    r.fulfill({ status: 200, contentType: 'image/png', body: TINY_PNG }),
  );
  await page.route('**/api/v1/scene-presets', (r) => r.fulfill(jsonBody(JSON.stringify(MOCK_PRESETS))));
  await page.route('**/api/v1/auth/session', (r) =>
    r.fulfill(
      jsonBody(
        JSON.stringify(
          isAuth()
            ? { authenticated: true, user: MOCK_USER, pendingRegistration: null }
            : { authenticated: false, user: null, pendingRegistration: null },
        ),
      ),
    ),
  );
  await page.route('**/api/v1/stage-profiles/me', (r) => r.fulfill(jsonBody(MOCK_ME_JSON)));
  await page.route('**/api/v1/stage-profiles/public/mob-minh', (r) => r.fulfill(jsonBody(MOCK_PUBLIC_JSON)));
}

const HOSTILE_WEBVIEW_SCRIPT = [
  'delete window.WebGLRenderingContext; delete window.WebGL2RenderingContext;',
  'const __m = window.matchMedia.bind(window);',
  'window.matchMedia = (q) => { const r = __m(q); return { matches: r.matches, media: r.media, addListener() {}, removeListener() {} }; };',
  'Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: () => Promise.reject(new DOMException("Denied", "NotAllowedError")) } });',
  'Object.defineProperty(window, "sessionStorage", { configurable: true, get() { throw new DOMException("Blocked", "SecurityError"); } });',
  'document.execCommand = (c) => { window.__lastExecCmd = c; return c === "copy"; };',
].join('\n');

async function runHostileInAppScenario(
  browser: Browser,
  userAgent: string,
  viewport: { width: number; height: number },
): Promise<void> {
  const ctx = await browser.newContext({ userAgent, viewport });
  const page = await ctx.newPage();
  const pageErrors: string[] = [];
  const threeRequests: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('request', (req) => {
    if (/(?:three|scene-engine|assets\/dist-)/i.test(req.url())) threeRequests.push(req.url());
  });
  try {
    await page.addInitScript(HOSTILE_WEBVIEW_SCRIPT);
    await mockAllAppRoutes(page, true);
    await page.goto('/stages/mob-minh');
    await expect(page.getByTestId('public-stage-block-scn_tilt')).toBeVisible();
    await page.mouse.move(120, 220);
    await page.waitForTimeout(200);
    expect(threeRequests).toEqual([]);
    await expect(page.locator('.vs-pub-poster')).toHaveCount(2);

    await page.goto('/studio/3d-tilt-card');
    await expect(page.locator('.vs-viewport__fallback')).toBeVisible();

    await page.goto('/builder');
    const copyBtn = page.getByTestId('stage-copy-link-btn');
    await expect(copyBtn).toBeEnabled();
    await copyBtn.click();
    await expect(copyBtn).toHaveText('Copied');
    expect(await page.evaluate(() => (window as unknown as { __lastExecCmd?: string }).__lastExecCmd)).toBe(
      'copy',
    );
    expect(pageErrors).toEqual([]);
  } finally {
    await ctx.close();
  }
}

test('NFR-6 / DC §7.1: 0 tràn ngang trên 360px, 768px, 1280px, 2560px qua đủ S1, S2+S3, S4, S5, S7', async ({
  page,
}) => {
  const session = { authenticated: true };
  await mockAllAppRoutes(page, session);
  const viewports = [
    { width: 360, height: 780 },
    { width: 768, height: 1024 },
    { width: 1280, height: 800 },
    { width: 2560, height: 1440 },
  ];
  const screens = [
    ['/', true, 'h1'],
    ['/studio/3d-tilt-card', true, '[data-testid="studio-viewport"]'],
    ['/builder', true, '[data-testid="stage-copy-link-btn"]'],
    ['/stages/mob-minh', true, '[data-testid="public-stage-block-scn_tilt"]'],
    ['/login', false, '[data-testid="oauth-github-btn"]'],
  ] as const;
  for (const vp of viewports) {
    await page.setViewportSize(vp);
    for (const [path, auth, readySel] of screens) {
      session.authenticated = auth;
      await page.goto(path);
      await expect(page.locator(readySel).first()).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
        `${path} tràn ngang tại ${vp.width}px`,
      ).toBe(false);
    }
    session.authenticated = true;
    await page.goto('/studio/3d-tilt-card');
    await page.getByTestId('studio-open-export-btn').click();
    await expect(page.getByTestId('export-modal')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
    await page.keyboard.press('Escape');
  }
});

test('DC §7.1: S2 mobile 360×640 sticky preview <= 45vh bám đỉnh khi cuộn và fallback tĩnh không đè toolbar', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 640 } });
  const page = await ctx.newPage();
  try {
    await page.addInitScript('delete window.WebGLRenderingContext; delete window.WebGL2RenderingContext;');
    await mockAllAppRoutes(page, true);
    await page.goto('/studio/3d-tilt-card');
    const viewport = page.getByTestId('studio-viewport');
    await expect(viewport).toBeVisible();
    expect(await viewport.evaluate((el) => getComputedStyle(el).position)).toBe('sticky');
    expect((await viewport.boundingBox())?.height ?? 999).toBeLessThanOrEqual(640 * 0.45 + 2);
    const tb = await page.locator('.vs-viewport__toolbar').boundingBox();
    const banner = await page.locator('.vs-viewport__fallback-banner').boundingBox();
    expect(banner?.y ?? 0).toBeGreaterThanOrEqual((tb?.y ?? 0) + (tb?.height ?? 0) - 2);
    await page.evaluate(() => window.scrollTo(0, 420));
    expect((await viewport.boundingBox())?.y ?? 999).toBeLessThanOrEqual(60);
  } finally {
    await ctx.close();
  }
});

test('AS-4: In-app browser X (iOS 390×844) & Zalo (Android 360×800) chạy sạch chế độ thường & fallback khi WebView bị chặn', async ({
  browser,
}) => {
  for (const [ua, vp] of [
    [X_IOS_UA, { width: 390, height: 844 }],
    [ZALO_ANDROID_UA, { width: 360, height: 800 }],
  ] as const) {
    const normalCtx = await browser.newContext({ userAgent: ua, viewport: vp });
    const normalPage = await normalCtx.newPage();
    const errors: string[] = [];
    normalPage.on('pageerror', (e) => errors.push(e.message));
    try {
      await mockAllAppRoutes(normalPage, false);
      await normalPage.goto('/stages/mob-minh');
      await expect(normalPage.getByTestId('public-stage-block-scn_tilt')).toBeVisible();
      expect(await normalPage.locator('canvas').count()).toBeLessThanOrEqual(1);
      expect(errors).toEqual([]);
    } finally {
      await normalCtx.close();
    }
    await runHostileInAppScenario(browser, ua, vp);
  }
});
