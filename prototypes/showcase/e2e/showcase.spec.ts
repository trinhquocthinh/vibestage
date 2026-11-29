import { expect, test } from '@playwright/test';

test.describe('Showcase Chặng 0 (S10)', () => {
  test('tải 0 request ra domain ngoài, giữ tối đa 1 WebGL context khi đổi cả 3 mẫu', async ({ page }) => {
    const externalHosts: string[] = [];
    page.on('request', (req) => {
      const url = req.url();
      if (url.startsWith('http://127.0.0.1:4173') || url.startsWith('data:') || url.startsWith('blob:')) {
        return;
      }
      externalHosts.push(url);
    });

    await page.addInitScript(() => {
      const origGetContext = HTMLCanvasElement.prototype.getContext;
      let activeContexts = 0;
      let maxContexts = 0;
      (window as unknown as { __getWebglMetrics: () => { active: number; max: number } }).__getWebglMetrics =
        () => ({ active: activeContexts, max: maxContexts });

      HTMLCanvasElement.prototype.getContext = function (
        this: HTMLCanvasElement,
        type: string,
        ...args: unknown[]
      ) {
        const ctx = (origGetContext as (...a: unknown[]) => unknown).apply(this, [type, ...args]);
        if (ctx && (type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl')) {
          activeContexts += 1;
          if (activeContexts > maxContexts) maxContexts = activeContexts;
          const origRemove = HTMLCanvasElement.prototype.remove;
          this.remove = function (this: HTMLCanvasElement) {
            activeContexts = Math.max(0, activeContexts - 1);
            return origRemove.apply(this);
          };
        }
        return ctx;
      } as typeof HTMLCanvasElement.prototype.getContext;
    });

    await page.route('**/api/v1/events', (route) =>
      route.fulfill({ status: 202, contentType: 'application/json', body: '{"accepted":1}' }),
    );

    await page.goto('/?ref=x_post', { waitUntil: 'networkidle' });
    await page.waitForSelector('#webgl-mount canvas');

    await page.click('[data-preset-tab="glitch-type"]');
    await page.waitForSelector('#webgl-mount canvas');

    await page.click('[data-preset-tab="polaroid"]');
    await page.waitForSelector('#webgl-mount canvas');

    const metrics = await page.evaluate(() =>
      (window as unknown as { __getWebglMetrics: () => { active: number; max: number } }).__getWebglMetrics(),
    );
    expect(metrics.active).toBeLessThanOrEqual(1);
    expect(metrics.max).toBeLessThanOrEqual(1);
    expect(externalHosts).toEqual([]);
  });

  test('báo lỗi ERR_WAITLIST_CONSENT_REQUIRED khi thiếu tích đồng ý và không tràn ngang trên 360px', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.route('**/api/v1/events', (route) =>
      route.fulfill({ status: 202, contentType: 'application/json', body: '{"accepted":1}' }),
    );
    await page.goto('/', { waitUntil: 'networkidle' });

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);

    await page.fill('#waitlist-email', 'designer@studio.dev');
    await page.click('#waitlist-submit');

    const status = page.locator('#waitlist-status');
    await expect(status).toBeVisible();
    await expect(status).toContainText('ERR_WAITLIST_CONSENT_REQUIRED');
  });
});
