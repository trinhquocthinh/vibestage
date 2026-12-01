import { expect, test, type Page } from '@playwright/test';
import type { ScenePresetSummaryDto } from '@vibestage/contracts';
import { BATCH1_SCENE_PRESETS } from '@vibestage/scene-engine';

function buildPresetPayload(): { readonly items: readonly ScenePresetSummaryDto[] } {
  return {
    items: BATCH1_SCENE_PRESETS.map((preset) => ({
      id: preset.id,
      slug: preset.slug,
      name: preset.nameEn,
      category: preset.category,
      tier: preset.tier,
      status: preset.status,
      schemaVersion: preset.schemaVersion,
      thumbnailUrl: null,
      heroKeyframe: preset.heroKeyframe,
      parameterGroups: preset.parameterGroups,
    })),
  };
}

async function mockPresetsRoute(page: Page, failFirst = false): Promise<void> {
  let failedOnce = false;
  await page.route('**/api/v1/scene-presets', async (route) => {
    if (failFirst && !failedOnce) {
      failedOnce = true;
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'ERR_INTERNAL', message: 'Catalog DB unavailable' } }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(buildPresetPayload()),
    });
  });
}

async function mockSocialExportRoutes(page: Page, callLog: string[]): Promise<void> {
  let authorizeAttempt = 0;
  await page.route('**/api/v1/social-exports/authorize', async (route) => {
    authorizeAttempt += 1;
    callLog.push('authorize');
    if (authorizeAttempt === 2) {
      await route.fulfill({
        status: 429,
        contentType: 'application/json',
        body: JSON.stringify({
          error: { code: 'ERR_DAILY_QUOTA_EXCEEDED', message: 'Guest daily limit reached.' },
        }),
      });
      return;
    }
    if (authorizeAttempt === 3) {
      await route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({
          error: { code: 'ERR_PRO_PLAN_REQUIRED', message: 'Upgrade required for Pro export.' },
        }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        exportToken: 'tok_e2e_carousel',
        expiresAt: '2026-11-30T23:59:59.000Z',
        effectiveSignature: { mode: 'platform_badge', customHandle: null },
        resolutionPx: { width: 1080, height: 1350 },
        remainingDailyQuota: 2,
      }),
    });
  });
  await page.route('**/api/v1/social-exports/commit', async (route) => {
    callLog.push('commit');
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ committed: true, idempotentReplay: false, remainingDailyQuota: 1 }),
    });
  });
}

test('S1 Preset Catalog: đủ 4 trạng thái (error/retry, 8 preset 0 WebGL, filter/empty) và điều hướng sang Studio', async ({
  page,
}) => {
  await mockPresetsRoute(page, true);
  await page.goto('/');

  await expect(page.getByTestId('catalog-error-panel')).toContainText('ERR_INTERNAL');
  await page.getByTestId('catalog-retry-btn').click();
  await expect(page.getByTestId('catalog-result-count')).toContainText('Showing 8 of 8 presets');
  expect(await page.locator('canvas').count()).toBe(0);

  await page.getByTestId('catalog-tier-pro').click();
  await expect(page.getByTestId('catalog-result-count')).toContainText('Showing 3 of 8 presets');
  await page.getByTestId('catalog-category-kinetic-type').click();
  await expect(page.getByTestId('catalog-empty-panel')).toBeVisible();
  await page.getByTestId('catalog-reset-filters-btn').click();
  await expect(page.getByTestId('catalog-result-count')).toContainText('Showing 8 of 8 presets');

  await page.getByTestId('catalog-open-3d-tilt-card').click();
  await expect(page).toHaveURL(/\/studio\/3d-tilt-card$/);
  await expect(page.getByTestId('studio-preset-select')).toBeVisible();
});

test('S2 Studio Workbench: trạng thái lỗi ERR_* -> Retry phục hồi WEBGL LIVE và trạng thái rỗng an toàn', async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await mockPresetsRoute(page, true);
  await page.goto('/studio/3d-tilt-card');
  await expect(page.getByTestId('studio-error-state')).toContainText('ERR_INTERNAL');
  await expect(page.getByTestId('studio-header-export-btn')).toBeDisabled();

  await page.getByTestId('studio-retry-btn').click();
  await expect(page.getByText('WEBGL LIVE')).toBeVisible();
  await expect(page.locator('[data-testid="studio-preset-select"] option')).toHaveCount(8);

  await page.unroute('**/api/v1/scene-presets');
  await page.route('**/api/v1/scene-presets', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items: [] }),
    });
  });
  await page.goto('/studio');
  await expect(page.getByTestId('studio-empty-state')).toBeVisible();
  await expect(page.getByTestId('studio-header-export-btn')).toBeDisabled();
  expect(await page.locator('canvas').count()).toBe(0);
  expect(pageErrors).toEqual([]);
});

test('S2 Sticky Mobile 390×844: tương phản #FF5500/#09090B, touch >= 44px và viewport ghim khi cuộn', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockPresetsRoute(page);
  await page.goto('/studio/3d-tilt-card');
  await expect(page.getByTestId('studio-open-export-btn')).toBeVisible();

  const headerExport = page.getByTestId('studio-header-export-btn');
  const exportColors = await headerExport.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { bg: cs.backgroundColor, color: cs.color };
  });
  expect(exportColors.bg).toBe('rgb(255, 85, 0)');
  expect(exportColors.color).toBe('rgb(9, 9, 11)');

  const headerBox = await headerExport.boundingBox();
  expect(headerBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  const modeToggle = page.getByTestId('viewport-mode-toggle');
  const modeBox = await modeToggle.boundingBox();
  expect(modeBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  await modeToggle.click();
  await expect(modeToggle).toHaveText('Carousel 4:5');

  await page.evaluate(() => window.scrollTo(0, 600));
  const viewportBox = await page.getByTestId('studio-viewport').boundingBox();
  expect(viewportBox?.y ?? 999).toBeLessThanOrEqual(64);
});

test('S3 ExportModal: mở bằng phím Enter, Esc đóng, Carousel + Add Slide, /authorize->/commit, Web Code & lỗi', async ({
  page,
}) => {
  const callLog: string[] = [];
  await mockPresetsRoute(page);
  await mockSocialExportRoutes(page, callLog);
  await page.goto('/studio/3d-tilt-card');
  await expect(page.getByText('WEBGL LIVE')).toBeVisible();

  const openBtn = page.getByTestId('studio-open-export-btn');
  await openBtn.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('export-modal')).toBeVisible();
  await expect(page.getByTestId('export-tab-social')).toBeFocused();
  await expect(page.getByTestId('export-preview-signature')).toHaveText('Made with VibeStage');

  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('export-tab-webcode')).toBeFocused();
  await expect(page.getByTestId('export-webcode-panel')).toContainText('Coming Soon');
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('export-tab-social')).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('export-modal')).toHaveCount(0);
  await expect(openBtn).toBeFocused();

  await openBtn.click();
  await page.getByTestId('export-mode-single').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('export-mode-carousel')).toBeFocused();
  await expect(page.getByTestId('export-submit-btn')).toBeDisabled();

  await page.getByTestId('export-scale-2x').click();
  await expect(page.getByTestId('export-pro-notice')).toContainText('Pro $9/mo');

  await page.getByTestId('export-add-slide-btn').click();
  await expect(page.getByTestId('export-submit-btn')).toBeEnabled();
  await page.getByTestId('export-submit-btn').click();

  await expect(page.getByTestId('export-success-banner')).toBeVisible({ timeout: 15_000 });
  expect(callLog).toEqual(['authorize', 'commit']);
  await expect(page.getByTestId('export-quota-pill')).toContainText('1/3 exports left today');

  await page.getByTestId('export-submit-btn').click();
  await expect(page.getByTestId('export-error-banner')).toContainText('00:00 UTC');
  await expect(page.getByTestId('export-quota-pill')).toContainText('0/3 exports left today');

  await page.getByTestId('export-submit-btn').click();
  await expect(page.getByTestId('export-error-banner')).toContainText('Pro $9/mo');

  await page.getByTestId('export-tab-webcode').click();
  await expect(page.getByTestId('export-webcode-panel')).toContainText('Coming Soon');
});
