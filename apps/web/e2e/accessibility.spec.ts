import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import type { MyStageProfileResponse, PublicStageViewDto } from '@vibestage/contracts';
import { BATCH1_SCENE_PRESETS } from '@vibestage/scene-engine';

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'];
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
  'base64',
);
const MOCK_USER = {
  id: 'usr_a11y',
  email: 'a11y@studio.example',
  displayName: 'Minh Tran',
  avatarUrl: null,
  subscriptionPlan: 'free' as const,
  preferredLocale: 'en' as const,
  createdAt: '2026-12-01T00:00:00.000Z',
};
const MOCK_PRESETS = {
  items: BATCH1_SCENE_PRESETS.map(({ nameEn, ...rest }) => ({ ...rest, name: nameEn, thumbnailUrl: null })),
};
const MOCK_SCENES: MyStageProfileResponse['scenes'] = [
  {
    sceneId: 'scn_tilt',
    title: '3D Glass Tilt Card',
    presetId: 'preset_3d_tilt',
    status: 'published',
    remixCount: 5,
    posterUrl: '/media/posters/scn_tilt.webp',
  },
  {
    sceneId: 'scn_glitch',
    title: 'Cyber Glitch Hero',
    presetId: 'preset_glitch_type',
    status: 'published',
    remixCount: 2,
    posterUrl: '/media/posters/scn_glitch.webp',
  },
  {
    sceneId: 'scn_draft',
    title: 'Kinetic Draft',
    presetId: 'preset_kinetic',
    status: 'draft',
    remixCount: 0,
    posterUrl: null,
  },
];
const MOCK_PUBLIC_STAGE: PublicStageViewDto = {
  handle: 'a11y-minh',
  displayName: 'Minh Design',
  bio: 'Interactive 3D cards and editorial WebGL showcase.',
  showFooterBadge: true,
  ogPosterUrl: null,
  blocks: [
    {
      id: 'blk_1',
      sceneId: 'scn_tilt',
      title: '3D Glass Tilt Card',
      presetId: 'preset_3d_tilt',
      presetSlug: '3d-tilt-card',
      presetTier: 'free',
      schemaVersion: 1,
      parameters: { headline: 'Hello' },
      allowRemix: true,
      gridSpan: '2x1',
      orderIndex: 0,
      targetUrl: 'https://github.com/minh',
      posterUrl: '/media/posters/scn_tilt.webp',
      posterWidth: 1200,
      posterHeight: 675,
    },
  ],
};

const jsonReply = (body: unknown, status = 200) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body),
});

async function assertZeroAxeViolations(page: Page, label: string): Promise<void> {
  expect(await page.locator('main aside').count(), `${label} không lồng <aside> trong <main>`).toBe(0);
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  const summary = results.violations.map(
    (v) => `[${v.impact ?? 'unknown'}] ${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(' ')}`,
  );
  if (summary.length > 0) console.log(`[A11Y-VIOLATION] ${label}:\n  ${summary.join('\n  ')}`);
  expect(summary, `${label} phải đạt 0 vi phạm WCAG 2.2 AA & best-practice`).toEqual([]);
}

async function assertKeyboardTabMovesFocus(page: Page): Promise<void> {
  await page.keyboard.press('Tab');
  const tag = await page.evaluate(() => document.activeElement?.tagName ?? 'NONE');
  expect(['A', 'BUTTON', 'INPUT', 'TEXTAREA', 'SELECT']).toContain(tag);
}

async function mockCommonApi(
  page: Page,
  session: { readonly authenticated: boolean; readonly pending?: boolean },
): Promise<void> {
  await page.route('**/media/**', (r) =>
    r.fulfill({ status: 200, contentType: 'image/png', body: TINY_PNG }),
  );
  await page.route('**/api/v1/scene-presets', (r) => r.fulfill(jsonReply(MOCK_PRESETS)));
  await page.route('**/api/v1/auth/session', (r) =>
    r.fulfill(
      jsonReply(
        session.authenticated
          ? { authenticated: true, user: MOCK_USER, pendingRegistration: null }
          : {
              authenticated: false,
              user: null,
              pendingRegistration: session.pending
                ? { provider: 'github', email: 'new@studio.example', displayName: 'New Creator' }
                : null,
            },
      ),
    ),
  );
}

test('NFR-6 / DC §7.2: S1 Preset Catalog (/), S7 /login & /onboarding/terms đạt 0 vi phạm WCAG 2.2 AA', async ({
  page,
}) => {
  await mockCommonApi(page, { authenticated: false });
  await page.goto('/');
  await expect(page.locator('h1')).toHaveCount(1);
  await assertKeyboardTabMovesFocus(page);
  await assertZeroAxeViolations(page, 'S1 /');

  await page.goto('/login');
  await expect(page.locator('h1')).toHaveCount(1);
  await assertZeroAxeViolations(page, 'S7 /login');

  await page.unroute('**/api/v1/auth/session');
  await mockCommonApi(page, { authenticated: false, pending: true });
  await page.goto('/onboarding/terms');
  await expect(page.locator('h1')).toHaveCount(1);
  await assertZeroAxeViolations(page, 'S7 /onboarding/terms');
});

test('NFR-6 / DC §7.2: S2 Studio (/studio/3d-tilt-card) & S3 ExportModal (Social/WebCode + ARIA tablist/Escape)', async ({
  page,
}) => {
  await mockCommonApi(page, { authenticated: true });
  await page.goto('/studio/3d-tilt-card');
  await expect(page.locator('h1')).toHaveCount(1);
  await assertZeroAxeViolations(page, 'S2 /studio/3d-tilt-card');

  const exportBtn = page.getByTestId('studio-open-export-btn');
  await exportBtn.click();
  const modal = page.getByTestId('export-modal');
  await expect(modal).toBeVisible();

  const socialTab = page.getByTestId('export-tab-social');
  const webCodeTab = page.getByTestId('export-tab-webcode');
  await expect(socialTab).toHaveAttribute('aria-controls', /.+/);
  await expect(webCodeTab).toHaveAttribute('aria-controls', /.+/);
  const socialPanelId = await socialTab.getAttribute('aria-controls');
  await expect(page.locator(`#${socialPanelId}`)).toHaveAttribute('aria-labelledby', /.+/);
  await assertZeroAxeViolations(page, 'S3 ExportModal Social');

  await socialTab.focus();
  await page.keyboard.press('ArrowRight');
  await expect(webCodeTab).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('export-webcode-panel')).toBeVisible();
  await assertZeroAxeViolations(page, 'S3 ExportModal WebCode');

  await page.keyboard.press('Escape');
  await expect(modal).toBeHidden();
});

test('NFR-6 / DC §7.2: S4 Stage Builder (/builder Empty, Ready & ScenePickerModal Escape/focus)', async ({
  page,
}) => {
  await mockCommonApi(page, { authenticated: true });
  await page.route('**/api/v1/stage-profiles/me', (r) =>
    r.fulfill(jsonReply({ profile: null, profileViews: 42, scenes: MOCK_SCENES })),
  );
  await page.goto('/builder');
  await expect(page.getByTestId('stage-empty-state')).toBeVisible();
  await assertZeroAxeViolations(page, 'S4 /builder Empty');

  await page.getByTestId('stage-scene-action-scn_tilt').click();
  await expect(page.getByTestId('stage-bento-grid')).toBeVisible();
  await assertZeroAxeViolations(page, 'S4 /builder Ready');

  const addSlotBtn = page.getByTestId('stage-add-slot-btn');
  await addSlotBtn.click();
  await expect(page.getByTestId('scene-picker-modal')).toBeVisible();
  await assertZeroAxeViolations(page, 'S4 ScenePickerModal');

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('scene-picker-modal')).toBeHidden();
  await expect(addSlotBtn).toBeFocused();
});

test('NFR-6 / DC §7.2: S5 /stages/:handle (Light, Dark, 404, 360px touch >= 44px & không đọc trùng canvas/poster)', async ({
  page,
}) => {
  await mockCommonApi(page, { authenticated: false });
  await page.route('**/api/v1/stage-profiles/public/a11y-minh', (r) =>
    r.fulfill(jsonReply(MOCK_PUBLIC_STAGE)),
  );
  await page.route('**/api/v1/stage-profiles/public/missing-stage', (r) =>
    r.fulfill(jsonReply({ error: { code: 'ERR_STAGE_NOT_AVAILABLE', message: 'Not available' } }, 404)),
  );

  await page.goto('/stages/a11y-minh');
  await expect(page.getByTestId('public-stage-page')).toHaveAttribute('data-theme', 'light');
  await assertKeyboardTabMovesFocus(page);
  await assertZeroAxeViolations(page, 'S5 /stages/:handle Light');

  // Nếu overlay WebGL đang gắn trên TilePoster thì không được lặp role="img" trùng alt của ảnh poster.
  const dupImgCount = await page.locator('.vs-pub-media [role="img"][aria-label]').count();
  expect(dupImgCount).toBe(0);

  await page.getByTestId('public-stage-theme-dark').click();
  await expect(page.getByTestId('public-stage-page')).toHaveAttribute('data-theme', 'dark');
  await assertZeroAxeViolations(page, 'S5 /stages/:handle Dark');

  // Mobile < 768px (kiểm tra ở 700px & 360px theo DC §7.1): nút Remix đạt vùng chạm >= 44px.
  for (const vp of [
    { width: 700, height: 844 },
    { width: 360, height: 780 },
  ]) {
    await page.setViewportSize(vp);
    const box = await page.getByTestId('public-stage-remix-scn_tilt').boundingBox();
    expect(box?.height ?? 0, `Remix button height tại ${vp.width}px`).toBeGreaterThanOrEqual(44);
  }

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/stages/missing-stage');
  await expect(page.getByTestId('public-stage-not-found')).toBeVisible();
  await assertZeroAxeViolations(page, 'S5 /stages/:handle 404');
});
