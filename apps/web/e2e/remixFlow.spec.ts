import { createHmac } from 'node:crypto';
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';

const LOCAL_SESSION_SECRET = 'vibestage-local-dev-session-hmac-secret-do-not-use-0001';
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:4174';

const WEBP_HDR = [0x52, 0x49, 0x46, 0x46, 0x18, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x58];

function makeValidWebp(w: number, h: number, seed: number): Buffer {
  const b = Buffer.alloc(32);
  b.set(WEBP_HDR, 0);
  b.set([(w - 1) & 0xff, (w - 1) >> 8, 0, (h - 1) & 0xff, (h - 1) >> 8, 0, 0, seed], 24);
  return b;
}

function signPendingOAuthCookie(payload: Record<string, unknown>): string {
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', LOCAL_SESSION_SECRET)
    .update(`vibestage:pending-oauth:v1.${payloadB64}`)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

interface SeedAuthorOpts {
  readonly userKey: string;
  readonly plan: 'free' | 'pro';
  readonly presetId: string;
  readonly sceneTitle: string;
  readonly parameters: Record<string, string | number | boolean>;
  readonly handle: string;
  readonly seed: number;
}

async function seedAuthorStage(request: APIRequestContext, o: SeedAuthorOpts): Promise<string> {
  const seedRes = await request.post(`${BASE_URL}/api/v1/dev/seed-session`, {
    data: { userKey: o.userKey, plan: o.plan },
  });
  expect(seedRes.status()).toBe(200);
  const cookie = (seedRes.headers()['set-cookie'] ?? '').split(';')[0] ?? '';
  const headers = { cookie, origin: BASE_URL };

  const createRes = await request.post(`${BASE_URL}/api/v1/scenes`, {
    headers,
    data: { presetId: o.presetId, title: o.sceneTitle, parameters: o.parameters },
  });
  expect(createRes.status()).toBe(201);
  const { id: sceneId } = (await createRes.json()) as { id: string };

  const poster = { name: 'p.webp', mimeType: 'image/webp', buffer: makeValidWebp(1080, 1080, o.seed) };
  const patchRes = await request.patch(`${BASE_URL}/api/v1/scenes/${sceneId}`, {
    headers,
    multipart: { targetStatus: 'published', poster },
  });
  expect(patchRes.status()).toBe(200);

  const stagePayload = JSON.stringify({
    handle: o.handle,
    displayName: o.handle,
    bio: 'Remix E2E',
    targetStatus: 'published',
    blocks: [{ sceneId, gridSpan: '2x1', orderIndex: 0, targetUrl: null }],
  });
  const ogPosterBlob = {
    name: 'og.webp',
    mimeType: 'image/webp',
    buffer: makeValidWebp(1200, 630, o.seed + 50),
  };
  const stageRes = await request.put(`${BASE_URL}/api/v1/stage-profiles/me`, {
    headers,
    multipart: { payload: stagePayload, ogPosterBlob },
  });
  expect(stageRes.status()).toBe(200);
  return sceneId;
}

async function completeMockGithubOAuth(page: Page, nextPath: string): Promise<void> {
  await page.route('**/api/v1/auth/oauth/github/start', async (route) => {
    const value = signPendingOAuthCookie({
      provider: 'github',
      providerSubject: 'gh_e2e_remixer_b',
      email: 'lan-remixer@studio.example',
      displayName: 'Lan Remixer',
      avatarUrl: null,
      redirectAfterLogin: nextPath,
      expiresAtMs: Date.now() + 600_000,
    });
    await page.context().addCookies([{ name: 'vs_pending_oauth', value, url: BASE_URL }]);
    const authorizeUrl = `${BASE_URL}/onboarding/terms?next=${encodeURIComponent(nextPath)}`;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ authorizeUrl }),
    });
  });
  await page.getByTestId('oauth-github-btn').click();
  await expect(page).toHaveURL(/\/onboarding\/terms\?next=/);
  await page.getByTestId('terms-accept-checkbox').check();
  await page.getByTestId('terms-submit-btn').click();
}

const LOCKED_STAGE_JSON =
  '{"handle":"e2e-pro-locked","displayName":"Locked Creator","bio":null,"showFooterBadge":false,"ogPosterUrl":null,"blocks":[{"id":"blk_locked","sceneId":"scn_locked_1","title":"Locked Cube","presetId":"preset_cube_showcase","presetSlug":"3d-cube-showcase","presetTier":"pro","schemaVersion":1,"parameters":{"accentColor":"#3366FF"},"allowRemix":false,"gridSpan":"2x1","orderIndex":0,"targetUrl":null,"posterUrl":null,"posterWidth":null,"posterHeight":null}]}';

async function assertLockedRemixButtonHidden(browser: Browser): Promise<void> {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  try {
    await page.route('**/api/v1/stage-profiles/public/e2e-pro-locked', (r) =>
      r.fulfill({ status: 200, contentType: 'application/json', body: LOCKED_STAGE_JSON }),
    );
    await page.goto('/stages/e2e-pro-locked');
    await expect(page.getByTestId('public-stage-block-scn_locked_1')).toBeVisible();
    await expect(page.getByTestId('public-stage-remix-scn_locked_1')).toHaveCount(0);
  } finally {
    await ctx.close();
  }
}

test('TC-059: khách bấm Remix -> đăng nhập OAuth -> tự động remix mở Studio sạch dữ liệu cá nhân -> sửa & công bố Stage mới', async ({
  browser,
  request,
}) => {
  const sceneAId = await seedAuthorStage(request, {
    userKey: 'e2e_remix_author_a',
    plan: 'free',
    presetId: 'preset_3d_tilt',
    sceneTitle: 'Minh Private Secret Title',
    parameters: {
      headline: 'Minh Private Secret',
      roleTag: 'FOUNDER @ STEALTH',
      accentColor: '#00DDAA',
      lightIntensity: 1.25,
      tiltDepth: 0.35,
    },
    handle: 'e2e-remix-a',
    seed: 11,
  });

  const guestCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await guestCtx.newPage();
  try {
    await page.goto('/stages/e2e-remix-a');
    const remixBtn = page.getByTestId(`public-stage-remix-${sceneAId}`);
    await expect(remixBtn).toBeVisible();
    expect((await remixBtn.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);

    await page.setViewportSize({ width: 1280, height: 860 });
    await remixBtn.click();

    const expectedNext = `/stages/e2e-remix-a?remix=${sceneAId}`;
    await expect(page).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent(expectedNext)}&ref=remix$`));
    await completeMockGithubOAuth(page, expectedNext);

    await expect(page).toHaveURL(/\/scenes\/scn_[a-f0-9]+$/, { timeout: 15_000 });
    const newSceneId = new URL(page.url()).pathname.split('/').pop() ?? '';
    expect(newSceneId).not.toBe(sceneAId);

    // Xóa 100% chuỗi cá nhân về mặc định preset, giữ nguyên phong cách (TC-027, BR-034).
    await expect(page.locator('#studio-param-headline')).toHaveValue('Design Engineer & Creative Builder');
    await expect(page.locator('#studio-param-roleTag')).toHaveValue('AVAILABLE FOR Q4 PROJECTS');
    await expect(page.locator('#studio-param-tiltDepth')).toHaveValue('0.35');
    await expect(page.locator('#studio-param-lightIntensity')).toHaveValue('1.25');
    await expect(page.locator('#studio-scene-title')).not.toHaveValue(/Minh Private/);

    // B sửa chữ mới -> Save & Publish -> vào /builder công bố /stages/e2e-remix-b -> mở xem ngay.
    await page.locator('#studio-param-headline').fill('Lan Remixed Showcase');
    await page.locator('#studio-scene-title').fill('Lan 3D Tilt');
    await page.getByTestId('studio-save-scene-btn').click();
    await expect(page.getByTestId('studio-saved-scene-status')).toHaveText('PUBLISHED', { timeout: 15_000 });

    await page.getByTestId('studio-manage-builder-link').click();
    await expect(page).toHaveURL(/\/builder$/);
    await page.getByTestId(`stage-scene-action-${newSceneId}`).click();
    await page.getByTestId('stage-handle-input').fill('e2e-remix-b');
    await page.getByTestId('stage-publish-btn').click();
    await expect(page.getByTestId('stage-builder-notice')).toContainText('/stages/e2e-remix-b', {
      timeout: 15_000,
    });

    await page.goto('/stages/e2e-remix-b');
    await expect(page.getByTestId(`public-stage-block-${newSceneId}`)).toBeVisible();
  } finally {
    await guestCtx.close();
  }
});

test('TC-028 & TC-029: ẩn nút Remix khi allowRemix = false; gói Free remix mẫu Pro mở /studio/:slug kèm cảnh báo Pro và 0 bản ghi D1', async ({
  browser,
  request,
}) => {
  await assertLockedRemixButtonHidden(browser);

  const proSceneId = await seedAuthorStage(request, {
    userKey: 'e2e_remix_pro_author',
    plan: 'pro',
    presetId: 'preset_cube_showcase',
    sceneTitle: 'Author Pro Cube Secret',
    parameters: {
      primaryTitle: 'SECRET PRO LAUNCH',
      secondaryMetric: 'INTERNAL $5M',
      topBadge: 'CONFIDENTIAL',
      accentColor: '#3366FF',
      rimGlow: 1.2,
      spinSpeed: 1.1,
    },
    handle: 'e2e-pro-cube',
    seed: 22,
  });

  const freeSeed = await request.post(`${BASE_URL}/api/v1/dev/seed-session`, {
    data: { userKey: 'e2e_remix_free_member', plan: 'free' },
  });
  expect(freeSeed.status()).toBe(200);
  const freeCookie = (freeSeed.headers()['set-cookie'] ?? '').split(';')[0] ?? '';
  const [cookieName, cookieVal] = freeCookie.split('=');

  const freeCtx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  await freeCtx.addCookies([{ name: cookieName ?? 'vs_session', value: cookieVal ?? '', url: BASE_URL }]);
  const freePage = await freeCtx.newPage();
  try {
    await freePage.goto('/stages/e2e-pro-cube');
    await freePage.getByTestId(`public-stage-remix-${proSceneId}`).click();
    await expect(freePage).toHaveURL(/\/studio\/3d-cube-showcase$/, { timeout: 15_000 });
    await expect(freePage.getByTestId('studio-pro-draft-warning')).toContainText('ERR_PRO_PLAN_REQUIRED');
    await expect(freePage.locator('#studio-param-primaryTitle')).toHaveValue('LAUNCH V2.4 // ZERO LATENCY');
    await expect(freePage.locator('#studio-param-rimGlow')).toHaveValue('1.2');

    const meRes = await request.get(`${BASE_URL}/api/v1/stage-profiles/me`, {
      headers: { cookie: freeCookie },
    });
    expect(meRes.status()).toBe(200);
    expect(((await meRes.json()) as { scenes: unknown[] }).scenes).toHaveLength(0);
  } finally {
    await freeCtx.close();
  }
});
