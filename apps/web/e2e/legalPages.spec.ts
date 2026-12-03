import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'];

async function assertZeroAxe(page: Page, label: string) {
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  const violations = results.violations.map((v) => `${v.id} (${v.nodes.length})`);
  expect(violations, `${label} phải đạt 0 vi phạm WCAG 2.2 AA`).toEqual([]);
}

test('E5-S2-T3 /legal/*: hiển thị Hub, 5 tài liệu, alias /terms & /privacy, 404 slug lạ, 0 request ngoài & 0 vi phạm WCAG 2.2 AA', async ({
  page,
}) => {
  const externalRequests: string[] = [];
  page.on('request', (req) => {
    const url = req.url();
    if (
      /^https?:\/\//u.test(url) &&
      !url.startsWith('http://127.0.0.1') &&
      !url.startsWith('http://localhost')
    ) {
      externalRequests.push(url);
    }
  });

  // 1. Legal Hub (/legal)
  await page.goto('/legal');
  await expect(page.getByTestId('legal-page')).toBeVisible();
  await expect(page.getByTestId('legal-counsel-notice')).toContainText('legal and tax counsel');
  await expect(page.getByTestId('legal-hub-grid')).toBeVisible();
  await expect(page.getByTestId('legal-contact-box')).toContainText('vibestage-abuse@toniboy.io.vn');
  await expect(page.getByTestId('legal-contact-box')).toContainText('vibestage-dmca@toniboy.io.vn');
  await expect(page.getByTestId('legal-contact-box')).toContainText('vibestage-privacy@toniboy.io.vn');
  await assertZeroAxe(page, 'Legal Hub Desktop');

  // 2. Cả 5 văn bản + alias /terms & /privacy
  for (const [path, expectedHeading] of [
    ['/legal/terms', 'Terms of Service'],
    ['/legal/privacy', 'Privacy Policy'],
    ['/legal/license', 'Code Export'],
    ['/legal/dmca', 'DMCA'],
    ['/legal/refund', 'Refund'],
    ['/terms', 'Terms of Service'],
    ['/privacy', 'Privacy Policy'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByTestId('legal-doc-article')).toContainText(expectedHeading);
  }
  await assertZeroAxe(page, 'Legal Document Desktop');

  // 3. Mobile 390×844 không tràn ngang
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/legal/terms');
  await expect(page.getByTestId('legal-doc-article')).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);

  // 4. Slug không tồn tại -> Legal Not Found sạch
  await page.goto('/legal/unknown');
  await expect(page.getByTestId('legal-not-found')).toBeVisible();
  await expect(page.getByRole('link', { name: /Legal Hub/i })).toHaveAttribute('href', '/legal');

  expect(externalRequests, 'Trang /legal/* không được gọi request CDN ngoài').toEqual([]);
});
