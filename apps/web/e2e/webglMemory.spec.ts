import { expect, test, type CDPSession, type Page } from '@playwright/test';
import type { ScenePresetSummaryDto } from '@vibestage/contracts';
import { BATCH1_SCENE_PRESETS } from '@vibestage/scene-engine';

const HEAP_GROWTH_LIMIT_BYTES = 50 * 1024 * 1024;
const SWITCH_ITERATIONS = 20;

interface WebGLHookMetrics {
  readonly active: number;
  readonly max: number;
  readonly created: number;
  readonly lost: number;
}

interface InstrumentedWindow extends Window {
  __vsWebglMetrics?: { active: number; max: number; created: number; lost: number };
  __vsLastWebglContext?: WebGLRenderingContext | WebGL2RenderingContext | null;
}

function buildPresetCatalogPayload(): { readonly items: readonly ScenePresetSummaryDto[] } {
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

function installWebGLInstrumentation(): void {
  const win = window as InstrumentedWindow;
  const metrics = { active: 0, max: 0, created: 0, lost: 0 };
  const activeCanvases = new WeakSet<HTMLCanvasElement>();
  win.__vsWebglMetrics = metrics;
  win.__vsLastWebglContext = null;

  const originalGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function patchedGetContext(
    this: HTMLCanvasElement,
    contextId: string,
    options?: unknown,
  ) {
    const ctx = originalGetContext.call(
      this,
      contextId as '2d',
      options as CanvasRenderingContext2DSettings | undefined,
    );
    const isWebgl = contextId === 'webgl' || contextId === 'webgl2' || contextId === 'experimental-webgl';
    if (isWebgl && ctx) {
      win.__vsLastWebglContext = ctx as unknown as WebGLRenderingContext | WebGL2RenderingContext;
      if (!activeCanvases.has(this)) {
        activeCanvases.add(this);
        metrics.created += 1;
        metrics.active += 1;
        metrics.max = Math.max(metrics.max, metrics.active);
        this.addEventListener('webglcontextlost', () => {
          if (!activeCanvases.delete(this)) return;
          metrics.active = Math.max(0, metrics.active - 1);
          metrics.lost += 1;
        });
      }
    }
    return ctx;
  } as typeof HTMLCanvasElement.prototype.getContext;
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

async function measureUsedHeapBytes(cdp: CDPSession): Promise<number> {
  await cdp.send('HeapProfiler.collectGarbage');
  const { metrics } = await cdp.send('Performance.getMetrics');
  const heapEntry = metrics.find((entry) => entry.name === 'JSHeapUsedSize');
  return heapEntry?.value ?? 0;
}

async function readWebGLMetrics(page: Page): Promise<WebGLHookMetrics> {
  return page.evaluate(() => {
    const win = window as InstrumentedWindow;
    return win.__vsWebglMetrics ?? { active: 0, max: 0, created: 0, lost: 0 };
  });
}

async function setupStudioPage(page: Page): Promise<{ readonly externalRequests: string[] }> {
  const externalRequests: string[] = [];
  await page.addInitScript(installWebGLInstrumentation);
  page.on('request', (req) => {
    const url = req.url();
    const isAllowed =
      url.startsWith('http://127.0.0.1:4174/') ||
      (process.env.PLAYWRIGHT_BASE_URL ? url.startsWith(process.env.PLAYWRIGHT_BASE_URL) : false) ||
      url.startsWith('data:') ||
      url.startsWith('blob:');
    if (!isAllowed) externalRequests.push(url);
  });
  await page.route('**/api/v1/scene-presets', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(buildPresetCatalogPayload()),
    });
  });

  await page.goto('/studio');
  await expect(page.getByTestId('studio-preset-select')).toBeVisible();
  await expect(page.locator('.vs-viewport__canvas-host canvas')).toBeVisible();
  await expect(page.getByText('WEBGL LIVE')).toBeVisible();
  await waitTwoAnimationFrames(page);
  return { externalRequests };
}

test('TC-055: đổi 8 mẫu Đợt 1 20 lần giữ tăng heap < 50MB, active WebGL <= 1 và phục hồi sau context lost', async ({
  page,
}) => {
  const { externalRequests } = await setupStudioPage(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  await cdp.send('HeapProfiler.enable');

  const presetIds = BATCH1_SCENE_PRESETS.map((p) => p.id);
  const select = page.getByTestId('studio-preset-select');
  const canvas = page.locator('.vs-viewport__canvas-host canvas');

  const baselineBytes = await measureUsedHeapBytes(cdp);
  for (let i = 0; i < SWITCH_ITERATIONS; i += 1) {
    const nextPresetId = presetIds[(i + 1) % presetIds.length]!;
    await select.selectOption(nextPresetId);
    await expect(canvas).toBeVisible();
    await waitTwoAnimationFrames(page);
  }
  const finalBytes = await measureUsedHeapBytes(cdp);
  const deltaBytes = finalBytes - baselineBytes;
  const deltaMb = deltaBytes / (1024 * 1024);

  const metricsAfterSwitches = await readWebGLMetrics(page);
  console.log(
    `[TC-055] switches=${SWITCH_ITERATIONS} baselineMB=${(baselineBytes / 1048576).toFixed(2)} finalMB=${(finalBytes / 1048576).toFixed(2)} deltaMB=${deltaMb.toFixed(2)} webgl=${JSON.stringify(metricsAfterSwitches)}`,
  );

  expect(deltaBytes).toBeLessThan(HEAP_GROWTH_LIMIT_BYTES);
  expect(metricsAfterSwitches.max).toBeLessThanOrEqual(1);
  expect(metricsAfterSwitches.active).toBe(1);
  expect(externalRequests).toEqual([]);

  await page.evaluate(() => {
    const gl = (window as InstrumentedWindow).__vsLastWebglContext;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  });
  await expect(
    page.getByText('WebGL context was lost. Switched safely to static preview mode.'),
  ).toBeVisible();

  await select.selectOption(presetIds[7]!);
  await expect(canvas).toBeVisible();
  await expect(page.getByText('WEBGL LIVE')).toBeVisible();
  await waitTwoAnimationFrames(page);

  const recoveredMetrics = await readWebGLMetrics(page);
  expect(recoveredMetrics.max).toBeLessThanOrEqual(1);
  expect(recoveredMetrics.active).toBe(1);
  expect(recoveredMetrics.lost).toBeGreaterThanOrEqual(1);
});
