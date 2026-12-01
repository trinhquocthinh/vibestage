import { expect, test, type Download, type Page } from '@playwright/test';
import {
  assertGuestFunnelEventsAndCookie,
  attachFunnelEventCollector,
  waitForCommittedFunnelEvent,
} from './helpers/funnelEventInspector.js';
import {
  inspectCarouselZip,
  inspectRenderedSlidePixels,
  parsePngDimensions,
  readDownloadBytes,
} from './helpers/pngAndZipInspector.js';

interface AuthorizeResponseBody {
  readonly effectiveSignature: { readonly mode: string; readonly customHandle: string | null };
  readonly remainingDailyQuota: number;
}

interface CommitResponseBody {
  readonly committed: boolean;
  readonly remainingDailyQuota: number;
}

async function waitTwoAnimationFrames(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => resolve());
        });
      }),
  );
}

function areBytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.byteLength !== right.byteLength) return false;
  return left.every((value, idx) => value === right[idx]);
}

async function submitGuestExportAndCapture(page: Page): Promise<{
  readonly authStatus: number;
  readonly authBody: AuthorizeResponseBody;
  readonly commitStatus: number;
  readonly commitBody: CommitResponseBody;
  readonly download: Download;
  readonly pngBytes: Uint8Array;
}> {
  const authPromise = page.waitForResponse(
    (res) => res.url().includes('/api/v1/social-exports/authorize') && res.request().method() === 'POST',
  );
  const commitPromise = page.waitForResponse(
    (res) => res.url().includes('/api/v1/social-exports/commit') && res.request().method() === 'POST',
  );
  const downloadPromise = page.waitForEvent('download');

  await page.getByTestId('export-submit-btn').click();
  const [authRes, commitRes, download] = await Promise.all([authPromise, commitPromise, downloadPromise]);
  await expect(page.getByTestId('export-success-banner')).toBeVisible({ timeout: 15_000 });

  return {
    authStatus: authRes.status(),
    authBody: (await authRes.json()) as AuthorizeResponseBody,
    commitStatus: commitRes.status(),
    commitBody: (await commitRes.json()) as CommitResponseBody,
    download,
    pngBytes: await readDownloadBytes(download),
  };
}

async function runCubeSingleExport(page: Page): Promise<number> {
  const authPromise = page.waitForResponse(
    (res) => res.url().includes('/api/v1/social-exports/authorize') && res.request().method() === 'POST',
  );
  const commitPromise = page.waitForResponse(
    (res) => res.url().includes('/api/v1/social-exports/commit') && res.request().method() === 'POST',
  );
  const downloadPromise = page.waitForEvent('download');

  const t0 = performance.now();
  await page.getByTestId('export-submit-btn').click();
  const [authRes, commitRes, download] = await Promise.all([authPromise, commitPromise, downloadPromise]);
  const pngBytes = await readDownloadBytes(download);
  const singleMs = performance.now() - t0;

  expect(authRes.status()).toBe(200);
  expect(commitRes.status()).toBe(200);
  await expect(page.getByTestId('export-success-banner')).toContainText('3d-cube-showcase-4x5.png');
  expect(singleMs).toBeLessThan(2_000);
  expect(parsePngDimensions(pngBytes)).toEqual({ width: 1080, height: 1350 });
  const pixels = await inspectRenderedSlidePixels(page, pngBytes);
  expect(pixels.centerNonBgRatio).toBeGreaterThan(0.08);
  expect(pixels.centerBrightPixelCount).toBeGreaterThan(500);
  return singleMs;
}

async function runCubeCarousel5Export(page: Page): Promise<number> {
  await page.getByTestId('export-mode-carousel').click();
  for (let i = 0; i < 4; i += 1) {
    await page.getByTestId('export-add-slide-btn').click();
  }
  await page.getByTestId('export-slide-headline-1').fill('SLIDE 02 METRICS');
  await page.getByTestId('export-slide-headline-4').fill('SLIDE 05 SHIP NOW');

  const authPromise = page.waitForResponse(
    (res) => res.url().includes('/api/v1/social-exports/authorize') && res.request().method() === 'POST',
  );
  const commitPromise = page.waitForResponse(
    (res) => res.url().includes('/api/v1/social-exports/commit') && res.request().method() === 'POST',
  );
  const downloadPromise = page.waitForEvent('download');

  const c0 = performance.now();
  await page.getByTestId('export-submit-btn').click();
  const [authRes, commitRes, download] = await Promise.all([authPromise, commitPromise, downloadPromise]);
  const zipBytes = await readDownloadBytes(download);
  const carousel5Ms = performance.now() - c0;

  expect(authRes.status()).toBe(200);
  expect(commitRes.status()).toBe(200);
  await expect(page.getByTestId('export-success-banner')).toContainText('.zip');
  expect(download.suggestedFilename()).toMatch(/\.zip$/);
  expect(carousel5Ms).toBeLessThan(6_000);

  const slides = inspectCarouselZip(zipBytes);
  expect(slides).toHaveLength(5);
  slides.forEach((slide, idx) => {
    expect(slide.name).toBe(`slide-${String(idx + 1).padStart(2, '0')}.png`);
    expect({ width: slide.width, height: slide.height }).toEqual({ width: 1080, height: 1350 });
  });
  const firstPixels = await inspectRenderedSlidePixels(page, slides[0]!.bytes);
  const lastPixels = await inspectRenderedSlidePixels(page, slides[4]!.bytes);
  for (const metrics of [firstPixels, lastPixels]) {
    expect(metrics.centerNonBgRatio).toBeGreaterThan(0.08);
    expect(metrics.centerBrightPixelCount).toBeGreaterThan(500);
  }
  expect(areBytesEqual(slides[0]!.bytes, slides[4]!.bytes)).toBe(false);
  return carousel5Ms;
}

async function assertGuestSingleExportOutput(
  page: Page,
  captured: Awaited<ReturnType<typeof submitGuestExportAndCapture>>,
  elapsedMs: number,
): Promise<void> {
  expect(elapsedMs).toBeLessThan(60_000);
  expect(captured.authStatus).toBe(200);
  expect(captured.authBody.effectiveSignature.mode).toBe('platform_badge');
  if (!process.env.PLAYWRIGHT_BASE_URL) {
    expect(captured.authBody.remainingDailyQuota).toBe(3);
  } else {
    expect(captured.authBody.remainingDailyQuota).toBeGreaterThanOrEqual(1);
  }
  expect(captured.commitStatus).toBe(200);
  expect(captured.commitBody.committed).toBe(true);
  expect(captured.commitBody.remainingDailyQuota).toBe(captured.authBody.remainingDailyQuota - 1);
  await expect(page.getByTestId('export-quota-pill')).toContainText(
    `${captured.commitBody.remainingDailyQuota}/3 exports left today`,
  );
  expect(captured.download.suggestedFilename()).toMatch(/3d-tilt-card-4x5\.png$/);
  expect(parsePngDimensions(captured.pngBytes)).toEqual({ width: 1080, height: 1350 });
  const pixels = await inspectRenderedSlidePixels(page, captured.pngBytes);
  expect(pixels.centerNonBgRatio).toBeGreaterThan(0.08);
  expect(pixels.centerBrightPixelCount).toBeGreaterThan(500);
  expect(pixels.badgeRegionBrightPixels).toBeGreaterThan(120);
}

test.describe.serial('Guest Export & Cube Showcase Performance E2E (TC-058, TC-056)', () => {
  test('TC-058: luồng Guest mới hoàn toàn xuất ảnh đơn 4:5 gắn Made with VibeStage trong < 60s', async ({
    page,
  }) => {
    expect((await page.context().cookies()).length).toBe(0);
    const funnel = attachFunnelEventCollector(page);
    const startedAt = performance.now();

    await page.goto('/?ref=badge');
    await expect(page.getByTestId('catalog-result-count')).toContainText('Showing 8 of 8 presets');
    await page.getByTestId('catalog-open-3d-tilt-card').click();
    await expect(page).toHaveURL(/\/studio\/3d-tilt-card$/);
    await expect(page.getByText('WEBGL LIVE')).toBeVisible();

    await page.getByLabel('Card Headline', { exact: true }).fill('VibeStage Launch Ready');
    await page.getByLabel('Accent Light', { exact: true }).fill('#22D3EE');
    await page.getByTestId('studio-open-export-btn').click();
    await expect(page.getByTestId('export-mode-single')).toBeVisible();
    await page.getByTestId('export-ratio-4x5').click();
    await expect(page.getByTestId('export-preview-signature')).toContainText('Made with VibeStage');

    const [captured, committedEventRes] = await Promise.all([
      submitGuestExportAndCapture(page),
      waitForCommittedFunnelEvent(page),
    ]);
    const elapsedMs = performance.now() - startedAt;
    console.log(
      `[TC-058] elapsedMs=${elapsedMs.toFixed(1)} file=${captured.download.suggestedFilename()} bytes=${captured.pngBytes.byteLength}`,
    );

    await assertGuestSingleExportOutput(page, captured, elapsedMs);
    expect(committedEventRes.status()).toBe(202);
    await assertGuestFunnelEventsAndCookie(page, funnel);
  });

  test('TC-056: tốc độ kết xuất mẫu Interactive 3D Cube Showcase đơn < 2.0s và Carousel 5 trang < 6.0s', async ({
    page,
  }) => {
    const seedRes = await page.request.post('/api/v1/dev/seed-session', {
      data: { userKey: 'tc056_pro', plan: 'pro' },
    });
    expect(seedRes.status()).toBe(200);

    await page.goto('/studio/3d-cube-showcase');
    await expect(page.getByText('WEBGL LIVE')).toBeVisible();
    await waitTwoAnimationFrames(page);
    await page.getByTestId('studio-open-export-btn').click();
    await page.getByTestId('export-ratio-4x5').click();

    const singleMs = await runCubeSingleExport(page);
    const carousel5Ms = await runCubeCarousel5Export(page);
    console.log(`[TC-056] singleMs=${singleMs.toFixed(1)} carousel5Ms=${carousel5Ms.toFixed(1)}`);
  });
});
