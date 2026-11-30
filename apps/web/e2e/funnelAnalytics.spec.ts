import { expect, test } from '@playwright/test';

test.describe('Product Funnel Analytics Resilience E2E (E2-S4-T2)', () => {
  test('lỗi mạng tại POST /api/v1/events không chặn luồng xuất ảnh Studio và không phát sinh pageerror', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => {
      pageErrors.push(error.message);
    });

    // Dùng phiên Pro riêng để không tiêu thụ hạn mức Guest mặc định của TC-058 và bền vững khi chạy lặp SIT.
    const seedRes = await page.request.post('/api/v1/dev/seed-session', {
      data: { userKey: 'e2s4t2_events_offline', plan: 'pro' },
    });
    expect(seedRes.status()).toBe(200);

    const abortedBodies: string[] = [];
    await page.route('**/api/v1/events', async (route) => {
      abortedBodies.push(route.request().postData() ?? '');
      await route.abort('failed');
    });

    await page.goto('/studio/3d-tilt-card?ref=badge');
    await expect(page.getByText('WEBGL LIVE')).toBeVisible();
    await page.getByLabel('Card Headline', { exact: true }).fill('Offline Telemetry Check');
    await page.getByTestId('studio-open-export-btn').click();
    await page.getByTestId('export-ratio-4x5').click();

    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('export-submit-btn').click();
    const download = await downloadPromise;

    await expect(page.getByTestId('export-success-banner')).toBeVisible({ timeout: 15_000 });
    expect(download.suggestedFilename()).toMatch(/3d-tilt-card-4x5\.png$/);
    await expect
      .poll(() => abortedBodies.some((body) => body.includes('social_export_committed')), { timeout: 5_000 })
      .toBe(true);
    expect(pageErrors).toEqual([]);
  });
});
