import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { chromium, expect, test, type Page } from '@playwright/test';
import { extractDefaultSceneParameters } from '@vibestage/contracts';
import { BATCH1_SCENE_PRESETS } from '@vibestage/scene-engine';
import lighthouse from 'lighthouse';

const DIST_DIR = resolve(import.meta.dirname, '../dist');
const INITIAL_JS_BUDGET_BYTES = 90 * 1024;
const STAGE_HANDLE = 'lighthouse-minh';

interface ViteManifestEntry {
  readonly file: string;
  readonly src?: string;
  readonly isEntry?: boolean;
  readonly imports?: readonly string[];
}

function collectPublicStageStaticChunks(manifest: Record<string, ViteManifestEntry>): string[] {
  const entries = Object.values(manifest);
  const indexEntry = entries.find((e) => e.isEntry);
  const publicStageEntry = entries.find((e) => e.src?.includes('PublicStagePage.tsx'));
  expect(indexEntry).toBeDefined();

  const visited = new Set<string>();
  const walk = (entry: ViteManifestEntry | undefined) => {
    if (!entry || visited.has(entry.file)) return;
    visited.add(entry.file);
    for (const key of entry.imports ?? []) walk(manifest[key]);
  };
  walk(indexEntry);
  if (publicStageEntry) walk(publicStageEntry);
  return [...visited];
}

async function allocateFreePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const srv = createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolvePort(port));
    });
  });
}

async function generateRealWebpPoster(page: Page, accent: string, label: string): Promise<Buffer> {
  const dataUrl = await page.evaluate(
    ({ color, text }) => {
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1350;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#09090B';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = color;
      ctx.lineWidth = 10;
      ctx.strokeRect(120, 180, 840, 990);
      ctx.fillStyle = '#FAFAFA';
      ctx.font = '700 64px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(text, 540, 690);
      return canvas.toDataURL('image/webp', 0.85);
    },
    { color: accent, text: label },
  );
  return Buffer.from(dataUrl.replace(/^data:image\/webp;base64,/, ''), 'base64');
}

const STAGE_SEED_PRESETS = [
  { presetId: 'preset_3d_tilt', title: 'Glass Card', color: '#FF5500', span: '2x1' as const },
  { presetId: 'preset_glitch_type', title: 'Glitch Poster', color: '#A855F7', span: '1x1' as const },
  { presetId: 'preset_polaroid_film', title: 'Polaroid Reel', color: '#38BDF8', span: '1x1' as const },
];

async function createSeedScene(
  page: Page,
  baseOrigin: string,
  item: (typeof STAGE_SEED_PRESETS)[number],
  index: number,
) {
  const headers = { origin: baseOrigin };
  const presetDef = BATCH1_SCENE_PRESETS.find((p) => p.id === item.presetId)!;
  const createRes = await page.request.post(`${baseOrigin}/api/v1/scenes`, {
    headers,
    data: {
      presetId: item.presetId,
      title: item.title,
      parameters: extractDefaultSceneParameters(presetDef.parameterGroups),
    },
  });
  expect(createRes.status()).toBe(201);
  const created = (await createRes.json()) as { readonly id: string };
  const poster = await generateRealWebpPoster(page, item.color, item.title);
  const patchRes = await page.request.patch(`${baseOrigin}/api/v1/scenes/${created.id}`, {
    headers,
    multipart: {
      title: item.title,
      targetStatus: 'published',
      poster: { name: `poster-${index + 1}.webp`, mimeType: 'image/webp', buffer: poster },
    },
  });
  expect(patchRes.status()).toBe(200);
  return {
    sceneId: created.id,
    gridSpan: item.span,
    orderIndex: index,
    targetUrl: index === 0 ? 'https://github.com/minh' : null,
  };
}

async function seedPublishedStageProfile(page: Page, baseOrigin: string): Promise<string> {
  const headers = { origin: baseOrigin };
  const seedRes = await page.request.post(`${baseOrigin}/api/v1/dev/seed-session`, {
    headers,
    data: { userKey: 'e4s2t3_lighthouse_free', plan: 'free' },
  });
  expect(seedRes.status()).toBe(200);

  const blocks = [];
  for (let i = 0; i < STAGE_SEED_PRESETS.length; i += 1) {
    blocks.push(await createSeedScene(page, baseOrigin, STAGE_SEED_PRESETS[i]!, i));
  }

  const ogPoster = await generateRealWebpPoster(page, '#FF5500', 'Minh Design');
  const upsertRes = await page.request.put(`${baseOrigin}/api/v1/stage-profiles/me`, {
    headers,
    multipart: {
      payload: JSON.stringify({
        handle: STAGE_HANDLE,
        displayName: 'Minh Design',
        bio: 'Interactive 3D cards and editorial WebGL showcase.',
        hideFooterBadge: false,
        targetStatus: 'published',
        blocks,
      }),
      ogPosterBlob: { name: 'og-poster.webp', mimeType: 'image/webp', buffer: ogPoster },
    },
  });
  expect(upsertRes.status()).toBe(200);
  return `${baseOrigin}/stages/${STAGE_HANDLE}`;
}

test('NFR-1: tổng JS gzip ban đầu của /stages/:handle nhỏ hơn 90 KB và không modulepreload three/zod', () => {
  const manifest = JSON.parse(readFileSync(resolve(DIST_DIR, '.vite/manifest.json'), 'utf8')) as Record<
    string,
    ViteManifestEntry
  >;
  const html = readFileSync(resolve(DIST_DIR, 'index.html'), 'utf8');
  const staticChunks = collectPublicStageStaticChunks(manifest);

  let totalGzipBytes = 0;
  for (const file of staticChunks) {
    const content = readFileSync(resolve(DIST_DIR, file));
    totalGzipBytes += gzipSync(content).length;
    const text = content.toString('utf8');
    expect(text).not.toContain('THREE.WebGLRenderer');
    expect(text).not.toContain('ZodError');
  }

  console.log(
    `[NFR-1] staticChunks=${staticChunks.length} initialJsGzipKB=${(totalGzipBytes / 1024).toFixed(2)}`,
  );
  expect(totalGzipBytes).toBeLessThan(INITIAL_JS_BUDGET_BYTES);
  expect(html).not.toMatch(/rel="modulepreload"[^>]+(?:three|scene-engine|zod|dist-)/i);
});

test('TC-054 & NFR-6: Lighthouse Mobile 4G trên /stages/:handle đạt Performance >= 90, Accessibility >= 95, LCP < 1.8s, CLS < 0.05 và 0 request ngoài', async ({
  page,
  baseURL,
}) => {
  const baseOrigin = new URL(baseURL ?? 'http://127.0.0.1:4174').origin;
  await page.goto(baseOrigin);
  const stageUrl = await seedPublishedStageProfile(page, baseOrigin);
  const stageHtml = await (await page.request.get(stageUrl)).text();
  expect(stageHtml).toMatch(
    new RegExp(`property="og:image" content="${baseOrigin}/media/og-posters/[^"]+\\.webp"`),
  );

  const debugPort = await allocateFreePort();
  const browser = await chromium.launch({
    headless: true,
    args: [
      `--remote-debugging-port=${debugPort}`,
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--no-first-run',
    ],
  });

  try {
    const result = await lighthouse(stageUrl, {
      port: debugPort,
      onlyCategories: ['performance', 'accessibility'],
      output: 'json',
      logLevel: 'error',
    });
    expect(result?.lhr).toBeDefined();
    const lhr = result!.lhr;
    expect(lhr.configSettings.formFactor).toBe('mobile');

    const perfScore = lhr.categories.performance?.score ?? 0;
    const a11yScore = lhr.categories.accessibility?.score ?? 0;
    const lcpMs = lhr.audits['largest-contentful-paint']?.numericValue ?? Number.POSITIVE_INFINITY;
    const cls = lhr.audits['cumulative-layout-shift']?.numericValue ?? Number.POSITIVE_INFINITY;
    const tbtMs = lhr.audits['total-blocking-time']?.numericValue ?? Number.POSITIVE_INFINITY;

    const networkDetails = lhr.audits['network-requests']?.details as
      { readonly items?: ReadonlyArray<{ readonly url?: string }> } | undefined;
    const externalRequests = (networkDetails?.items ?? [])
      .map((item) => item.url ?? '')
      .filter((url) => {
        if (!url || url.startsWith('data:') || url.startsWith('blob:')) return false;
        try {
          return new URL(url).origin !== baseOrigin;
        } catch {
          return false;
        }
      });

    console.log(
      `[TC-054] perf=${Math.round(perfScore * 100)} a11y=${Math.round(a11yScore * 100)} lcpMs=${Math.round(lcpMs)} cls=${cls.toFixed(4)} tbtMs=${Math.round(tbtMs)} external=${externalRequests.length}`,
    );

    expect(perfScore).toBeGreaterThanOrEqual(0.9);
    expect(a11yScore).toBeGreaterThanOrEqual(0.95);
    expect(lcpMs).toBeLessThan(1800);
    expect(cls).toBeLessThan(0.05);
    expect(externalRequests).toEqual([]);
  } finally {
    await browser.close();
  }
});
