import { readFileSync } from 'node:fs';
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import type { AdminAbuseReportItemDto } from '@vibestage/contracts';

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:4174';
const WEBP_HDR = [0x52, 0x49, 0x46, 0x46, 0x18, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x58];
const TILT_PARAMS = {
  headline: 'Author A Live',
  roleTag: 'DESIGN ENGINEER',
  accentColor: '#FF5500',
  lightIntensity: 1.1,
  tiltDepth: 0.3,
};

function makeWebp(w: number, h: number, seed: number) {
  const buf = Buffer.alloc(32);
  buf.set(WEBP_HDR, 0);
  buf.set([(w - 1) & 0xff, (w - 1) >> 8, 0, (h - 1) & 0xff, (h - 1) >> 8, 0, 0, seed], 24);
  return { name: `p${seed}.webp`, mimeType: 'image/webp', buffer: buf };
}

function toCookie(cookieHeader: string) {
  const pair = cookieHeader.split(';')[0] ?? '';
  const eq = pair.indexOf('=');
  return { name: pair.slice(0, eq) || 'vs_session', value: pair.slice(eq + 1), url: BASE_URL };
}

async function withCleanPage<T>(
  browser: Browser,
  cookie: string | undefined,
  fn: (page: Page) => Promise<T>,
): Promise<T> {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  if (cookie) await ctx.addCookies([toCookie(cookie)]);
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  try {
    const out = await fn(page);
    expect(errors).toEqual([]);
    return out;
  } finally {
    await ctx.close();
  }
}

async function seedSession(request: APIRequestContext, userKey: string) {
  const res = await request.post(`${BASE_URL}/api/v1/dev/seed-session`, { data: { userKey, plan: 'free' } });
  expect(res.status()).toBe(200);
  const cookie = (res.headers()['set-cookie'] ?? '').split(';')[0] ?? '';
  const { user } = (await res.json()) as { user: { id: string } };
  return { cookie, userId: user.id, headers: { cookie, origin: BASE_URL } };
}

async function publishScene(
  request: APIRequestContext,
  headers: Record<string, string>,
  sceneId: string,
  seed: number,
) {
  const res = await request.patch(`${BASE_URL}/api/v1/scenes/${sceneId}`, {
    headers,
    multipart: { targetStatus: 'published', poster: makeWebp(1080, 1080, seed) },
  });
  expect(res.status()).toBe(200);
}

async function seedAuthorAAndRemixB(request: APIRequestContext, handleA: string) {
  const a = await seedSession(request, 'e2e_tc060_author_a');
  const sceneRes = await request.post(`${BASE_URL}/api/v1/scenes`, {
    headers: a.headers,
    data: { presetId: 'preset_3d_tilt', title: 'TC-060 Author A', parameters: TILT_PARAMS },
  });
  expect(sceneRes.status()).toBe(201);
  const { id: sceneAId } = (await sceneRes.json()) as { id: string };
  await publishScene(request, a.headers, sceneAId, 41);
  const stageRes = await request.put(`${BASE_URL}/api/v1/stage-profiles/me`, {
    headers: a.headers,
    multipart: {
      payload: JSON.stringify({
        handle: handleA,
        displayName: 'Author A TC060',
        bio: 'TC-060 stage',
        targetStatus: 'published',
        blocks: [{ sceneId: sceneAId, gridSpan: '2x1', orderIndex: 0, targetUrl: null }],
      }),
      ogPosterBlob: makeWebp(1200, 630, 42),
    },
  });
  expect(stageRes.status()).toBe(200);
  const { id: profileId } = (await stageRes.json()) as { id: string };

  const b = await seedSession(request, 'e2e_tc060_remixer_b');
  const remixRes = await request.post(`${BASE_URL}/api/v1/scenes/${sceneAId}/remix`, { headers: b.headers });
  expect(remixRes.status()).toBe(201);
  const { remixedSceneDraft } = (await remixRes.json()) as { remixedSceneDraft: { id: string } };
  await publishScene(request, b.headers, remixedSceneDraft.id, 55);
  return {
    cookieA: a.cookie,
    ownerId: a.userId,
    profileId,
    cookieB: b.cookie,
    sceneBId: remixedSceneDraft.id,
  };
}

type AdminMockInput = { reportId: string; profileId: string; handleA: string; ownerId: string };
const jsonRes = (status: number, body: unknown) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body),
});

async function mockAdminReportRoutes(page: Page, input: AdminMockInput) {
  const base: AdminAbuseReportItemDto = {
    id: input.reportId,
    targetType: 'stage_profile',
    targetId: input.profileId,
    reason: 'phishing',
    details: 'Phishing link reported in TC-060.',
    status: 'open',
    resolutionNote: null,
    resolvedByAdminEmail: null,
    createdAt: new Date().toISOString(),
    resolvedAt: null,
    targetLabel: input.handleA,
    targetStatus: 'published',
    targetOwnerId: input.ownerId,
    targetOwnerAccountStatus: 'active',
    slaDeadlineAt: new Date(Date.now() + 86_400_000).toISOString(),
  };
  let openItems: AdminAbuseReportItemDto[] = [base];
  let resolvedItems: AdminAbuseReportItemDto[] = [];
  await page.route('**/api/v1/admin/abuse-reports?**', (route) => {
    const st = new URL(route.request().url()).searchParams.get('status') ?? 'open';
    const items = st === 'open' ? openItems : st === 'actioned_suspended' ? resolvedItems : [];
    return route.fulfill(jsonRes(200, { items }));
  });
  await page.route(`**/api/v1/admin/abuse-reports/${input.reportId}/resolve`, async (route) => {
    const body = route.request().postDataJSON() as { decision: string; resolutionNote: string };
    expect(body.decision).toBe('suspend');
    const updated: AdminAbuseReportItemDto = {
      ...base,
      status: 'actioned_suspended',
      resolutionNote: body.resolutionNote,
      resolvedByAdminEmail: 'admin@vibestage.test',
      resolvedAt: new Date().toISOString(),
      targetStatus: 'suspended',
    };
    openItems = [];
    resolvedItems = [updated];
    await route.fulfill(jsonRes(200, updated));
  });
}

async function runAdminSuspendAndVerify404(browser: Browser, input: AdminMockInput) {
  await withCleanPage(browser, undefined, async (page) => {
    await mockAdminReportRoutes(page, input);
    await page.goto('/admin/moderation');
    await expect(page.getByTestId(`admin-report-row-${input.reportId}`)).toBeVisible();
    await page.getByTestId('admin-resolution-note-input').fill('Confirmed phishing link.');
    await page.getByTestId('admin-suspend-btn').click();
    await expect(page.getByTestId('admin-moderation-empty')).toBeVisible();
    await page.getByTestId('admin-filter-actioned_suspended').click();
    await expect(page.getByTestId(`admin-report-row-${input.reportId}`)).toBeVisible();
    const pattern = `**/api/v1/stage-profiles/public/${input.handleA}`;
    await page.route(pattern, (r) =>
      r.fulfill(jsonRes(404, { error: { code: 'ERR_STAGE_NOT_AVAILABLE', message: 'Unavailable.' } })),
    );
    await page.goto(`/stages/${input.handleA}`);
    await expect(page.getByTestId('public-stage-not-found')).toBeVisible();
    await page.unroute(pattern);
  });
}

async function exportAndHardDeleteAuthorA(page: Page, cookieA: string, handleA: string) {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.context().addCookies([toCookie(cookieA)]);
  let deleteStatus = 0;
  let deleteBody: unknown = null;
  await page.route('**/api/v1/accounts/me', async (route) => {
    const res = await route.fetch();
    deleteStatus = res.status();
    deleteBody = await res.json();
    await route.fulfill({ response: res });
  });
  await page.goto('/settings');
  await expect(page.getByTestId('settings-profile-card')).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('settings-export-btn').click(),
  ]);
  expect(download.suggestedFilename()).toBe('vibestage-account-export.json');
  const rawJson = readFileSync((await download.path())!, 'utf8');
  expect(rawJson).toContain(handleA);
  expect(rawJson).not.toContain('tokenHash');
  expect(rawJson).not.toContain('providerSubject');

  await page.getByTestId('settings-delete-input').fill('DELETE');
  await page.getByTestId('settings-delete-btn').click();
  await expect(page).toHaveURL(/\/$/u);
  expect(deleteStatus).toBe(200);
  expect(deleteBody).toEqual({ deleted: true });
  await page.unroute('**/api/v1/accounts/me');
  expect(errors).toEqual([]);
}

test('TC-060: Báo cáo vi phạm -> Admin Suspend (404) -> Export JSON -> Xóa cứng D1/R2 & bảo toàn Remix của User B', async ({
  browser,
  page,
  request,
}) => {
  const handleA = 'tc060-stage-a';
  const seeded = await seedAuthorAAndRemixB(request, handleA);
  const reportId = await withCleanPage(browser, undefined, async (guestPage) => {
    await guestPage.goto(`/stages/${handleA}`);
    await guestPage.getByTestId('public-stage-report-btn').click();
    await guestPage.getByTestId('report-reason-phishing').check();
    await guestPage.getByTestId('report-details-input').fill('Phishing link reported in TC-060.');
    const [res] = await Promise.all([
      guestPage.waitForResponse(
        (r) => r.url().includes('/api/v1/abuse-reports') && r.request().method() === 'POST',
      ),
      guestPage.getByTestId('report-submit-btn').click(),
    ]);
    expect(res.status()).toBe(201);
    await expect(guestPage.getByTestId('report-success-view')).toBeVisible();
    return ((await res.json()) as { id: string }).id;
  });

  await runAdminSuspendAndVerify404(browser, { reportId, ...seeded, handleA });
  await exportAndHardDeleteAuthorA(page, seeded.cookieA, handleA);
  const sessRes = await request.get(`${BASE_URL}/api/v1/auth/session`, {
    headers: { cookie: seeded.cookieA },
  });
  expect(await sessRes.json()).toMatchObject({ authenticated: false });
  const bSceneRes = await request.get(`${BASE_URL}/api/v1/scenes/${seeded.sceneBId}`, {
    headers: { cookie: seeded.cookieB },
  });
  expect(bSceneRes.status()).toBe(200);
  await withCleanPage(browser, seeded.cookieB, async (bPage) => {
    await bPage.goto(`/stages/${handleA}`);
    await expect(bPage.getByTestId('public-stage-not-found')).toBeVisible();
    await bPage.goto(`/scenes/${seeded.sceneBId}`);
    await expect(bPage.locator('#studio-scene-title')).toBeVisible({ timeout: 15_000 });
  });
});
