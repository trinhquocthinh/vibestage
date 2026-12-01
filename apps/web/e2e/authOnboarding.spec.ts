import { createHmac } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const LOCAL_SESSION_SECRET = 'vibestage-local-dev-session-hmac-secret-do-not-use-0001';
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:4174';

function signLocalPendingCookie(payload: Record<string, unknown>): string {
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = createHmac('sha256', LOCAL_SESSION_SECRET)
    .update(`vibestage:pending-oauth:v1.${payloadB64}`)
    .digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

async function captureQaShot(page: Page, fileName: string): Promise<void> {
  const shotDir = process.env.VS_S7_SHOT_DIR;
  if (!shotDir) return;
  mkdirSync(shotDir, { recursive: true });
  await page.screenshot({ path: join(shotDir, fileName), fullPage: true });
}

async function addPendingOAuthCookie(
  page: Page,
  input: { readonly subject: string; readonly email: string; readonly nextPath: string },
): Promise<void> {
  const value = signLocalPendingCookie({
    provider: 'github',
    providerSubject: input.subject,
    email: input.email,
    displayName: 'Minh E2E Studio',
    avatarUrl: null,
    redirectAfterLogin: input.nextPath,
    expiresAtMs: Date.now() + 600_000,
  });
  await page.context().addCookies([{ name: 'vs_pending_oauth', value, url: BASE_URL }]);
}

async function assertMobileTouchAndWidth(page: Page, testId: string): Promise<void> {
  await page.setViewportSize({ width: 390, height: 844 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
  const box = await page.getByTestId(testId).boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
}

async function startGuestTiltSaveFlow(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/?ref=remix');
  await expect(page.getByTestId('catalog-result-count')).toContainText('Showing 8 of 8 presets');
  await page.getByTestId('catalog-open-3d-tilt-card').click();

  await expect(page).toHaveURL(/\/studio\/3d-tilt-card$/);
  await expect(page.getByText('WEBGL LIVE')).toBeVisible();
  await page.getByLabel('Card Headline', { exact: true }).fill('Minh Launch Draft');
  await page.locator('#studio-scene-title').fill('Minh Saved Tilt');
  await page.waitForTimeout(300);
  await page.getByTestId('studio-save-scene-btn').click();

  await expect(page).toHaveURL(/\/login\?next=%2Fstudio%2F3d-tilt-card$/);
  await expect(page.getByTestId('login-draft-preserved-badge')).toContainText('3D Glass Tilt Card');
  await captureQaShot(page, 's7-login-desktop.png');
  await assertMobileTouchAndWidth(page, 'oauth-github-btn');
  await captureQaShot(page, 's7-login-mobile.png');
  await page.setViewportSize({ width: 1440, height: 900 });
}

async function interceptAndSubmitGithubOAuth(page: Page): Promise<void> {
  let receivedRedirectAfterLogin: string | undefined;
  await page.route('**/api/v1/auth/oauth/github/start', async (route) => {
    const parsed = JSON.parse(route.request().postData() ?? '{}') as { redirectAfterLogin?: string };
    receivedRedirectAfterLogin = parsed.redirectAfterLogin;
    await addPendingOAuthCookie(page, {
      subject: 'gh_e2e_free_1',
      email: 'minh-e2e@studio.example',
      nextPath: '/studio/3d-tilt-card',
    });
    await new Promise((r) => setTimeout(r, 150));
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ authorizeUrl: `${BASE_URL}/onboarding/terms?next=%2Fstudio%2F3d-tilt-card` }),
    });
  });

  const githubBtn = page.getByTestId('oauth-github-btn');
  await githubBtn.click();
  await expect(githubBtn).toBeDisabled();
  await expect(githubBtn).toContainText('Connecting...');
  await expect(page).toHaveURL(/\/onboarding\/terms\?next=%2Fstudio%2F3d-tilt-card$/);
  expect(receivedRedirectAfterLogin).toBe('/studio/3d-tilt-card');
}

async function verifyTermsAndCompleteFreeSignup(page: Page): Promise<void> {
  await expect(page.getByTestId('terms-identity-card')).toContainText('minh-e2e@studio.example');
  await expect(page.getByTestId('terms-draft-card')).toContainText('Minh Saved Tilt');
  expect(await page.locator('input[type="password"], input[type="tel"]').count()).toBe(0);

  const submitBtn = page.getByTestId('terms-submit-btn');
  const ctaColors = await submitBtn.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { bg: cs.backgroundColor, color: cs.color };
  });
  expect(ctaColors).toEqual({ bg: 'rgb(255, 85, 0)', color: 'rgb(9, 9, 11)' });

  await captureQaShot(page, 's7-terms-desktop.png');
  await assertMobileTouchAndWidth(page, 'terms-submit-btn');
  const termsLabelBox = await page.locator('.vs-auth-terms-label').boundingBox();
  expect(termsLabelBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  await captureQaShot(page, 's7-terms-mobile.png');
  await page.setViewportSize({ width: 1440, height: 900 });

  await submitBtn.click();
  await expect(page.getByTestId('terms-error-banner')).toContainText('ERR_TERMS_NOT_ACCEPTED');
  const keptDraft = await page.evaluate(() => sessionStorage.getItem('vs_transient_scene_draft_v1'));
  expect(keptDraft).not.toBeNull();

  await page.getByTestId('terms-accept-checkbox').check();
  await submitBtn.click();

  await expect(page).toHaveURL(/\/studio\/3d-tilt-card$/);
  await expect(page.getByTestId('studio-header-quota')).toHaveText('20/20 exports today');
  await expect(page.getByTestId('studio-saved-scene-card')).toContainText('DRAFT');
  await expect(page.locator('#studio-scene-title')).toHaveValue('Minh Saved Tilt');
  await expect(page.getByLabel('Card Headline', { exact: true })).toHaveValue('Minh Launch Draft');
}

async function runFreeOnboardingCase(page: Page): Promise<void> {
  await startGuestTiltSaveFlow(page);
  await interceptAndSubmitGithubOAuth(page);
  await verifyTermsAndCompleteFreeSignup(page);
}

async function runProDraftWarningCase(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/studio/3d-cube-showcase');
  await expect(page.getByText('WEBGL LIVE')).toBeVisible();
  await page.locator('#studio-scene-title').fill('Cube Pro Tryout');
  await page.getByTestId('studio-save-scene-btn').click();
  await expect(page).toHaveURL(/\/login\?next=%2Fstudio%2F3d-cube-showcase$/);

  await page.goto('/login?error=oauth_cancelled&next=%2Fstudio%2F3d-cube-showcase');
  await expect(page.getByTestId('login-error-banner')).toContainText('oauth_cancelled');
  await expect(page.getByTestId('login-draft-preserved-badge')).toContainText('Interactive 3D Cube Showcase');

  await addPendingOAuthCookie(page, {
    subject: 'gh_e2e_pro_1',
    email: 'protry-e2e@studio.example',
    nextPath: '/studio/3d-cube-showcase',
  });
  await page.goto('/onboarding/terms?next=%2Fstudio%2F3d-cube-showcase');
  await expect(page.getByTestId('terms-draft-card')).toContainText('ERR_PRO_PLAN_REQUIRED');

  await page.getByTestId('terms-accept-checkbox').check();
  await page.getByTestId('terms-submit-btn').click();

  await expect(page).toHaveURL(/\/studio\/3d-cube-showcase$/);
  await expect(page.getByTestId('studio-pro-draft-warning')).toContainText('ERR_PRO_PLAN_REQUIRED');
  await expect(page.locator('#studio-scene-title')).toHaveValue('Cube Pro Tryout');
  await expect(page.getByTestId('studio-saved-scene-card')).toHaveCount(0);
}

test.describe.serial('OAuth PKCE Onboarding & Draft Promotion E2E (TC-006..008, TC-063, BR-042)', () => {
  test('TC-006, TC-007 & DC §5 S7: guest giữ transientDraft qua /login -> /onboarding/terms và lưu bản nháp Free', async ({
    page,
  }) => {
    await runFreeOnboardingCase(page);
  });

  test('TC-008 & /login?error=oauth_cancelled: hủy OAuth giữ nháp; mẫu Pro trên Free trả cảnh báo ERR_PRO_PLAN_REQUIRED', async ({
    page,
  }) => {
    await runProDraftWarningCase(page);
  });
});
