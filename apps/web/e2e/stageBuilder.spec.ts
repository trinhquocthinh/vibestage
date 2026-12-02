import { expect, test, type Page } from '@playwright/test';
import type {
  MyStageProfileResponse,
  StageProfileDto,
  UpsertStageProfileRequest,
} from '@vibestage/contracts';
import { BATCH1_SCENE_PRESETS } from '@vibestage/scene-engine';

const MOCK_USER = {
  id: 'usr_e2e_minh',
  email: 'minh@studio.example',
  displayName: 'Minh Tran',
  avatarUrl: null,
  subscriptionPlan: 'free' as const,
  preferredLocale: 'en' as const,
  createdAt: '2026-12-01T00:00:00.000Z',
};

function makeScene(
  sceneId: string,
  title: string,
  presetId: string,
  status: 'published' | 'draft',
  remixCount: number,
): MyStageProfileResponse['scenes'][number] {
  return { sceneId, title, presetId, status, remixCount, posterUrl: null };
}

const MOCK_SCENES: MyStageProfileResponse['scenes'] = [
  makeScene('scn_tilt', '3D Glass Tilt Card', 'preset_3d_tilt', 'published', 12),
  makeScene('scn_polaroid', 'Polaroid Film Stack', 'preset_polaroid', 'published', 4),
  makeScene('scn_glitch', 'Cyber Glitch Hero', 'preset_glitch_type', 'published', 7),
  makeScene('scn_win95', 'Win95 Floating Window', 'preset_win95', 'published', 2),
  makeScene('scn_draft', 'Kinetic Type Draft', 'preset_kinetic', 'draft', 0),
];

async function mockAuthAndStageApi(
  page: Page,
  options: {
    readonly authenticated: boolean;
    readonly initialProfile?: StageProfileDto | null;
    readonly onPut?: (body: UpsertStageProfileRequest) => void;
  },
): Promise<void> {
  await page.route('**/api/v1/auth/session', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        options.authenticated
          ? { authenticated: true, user: MOCK_USER, pendingRegistration: null }
          : { authenticated: false, user: null, pendingRegistration: null },
      ),
    });
  });

  await page.route('**/api/v1/stage-profiles/me', async (route) => {
    if (route.request().method() === 'GET') {
      const payload: MyStageProfileResponse = {
        profile: options.initialProfile ?? null,
        profileViews: options.initialProfile?.viewCount ?? 128,
        scenes: MOCK_SCENES,
      };
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload) });
      return;
    }
    const body = route.request().postDataJSON() as UpsertStageProfileRequest;
    options.onPut?.(body);
    const saved: StageProfileDto = {
      id: 'prf_e2e_1',
      ownerId: MOCK_USER.id,
      handle: body.handle,
      displayName: body.displayName,
      bio: body.bio ?? null,
      hideFooterBadge: false,
      ogPosterR2Key: null,
      ogPosterUrl: null,
      status: body.targetStatus,
      viewCount: 128,
      blocks: body.blocks.map((block, index) => ({
        id: `blk_${index + 1}`,
        sceneId: block.sceneId,
        gridSpan: block.gridSpan,
        orderIndex: block.orderIndex,
        targetUrl: block.targetUrl ?? null,
        status: 'published',
        createdAt: '2026-12-01T10:00:00.000Z',
      })),
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-02T10:00:00.000Z',
    };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(saved) });
  });
}

test('S4 /builder: khách ẩn danh bị điều hướng sang /login?next=%2Fbuilder', async ({ page }) => {
  await mockAuthAndStageApi(page, { authenticated: false });
  await page.goto('/builder');
  await expect(page).toHaveURL(/\/login\?next=%2Fbuilder$/);
});

test('S4 /builder: trạng thái Empty State 3 bước và thêm cảnh đầu tiên từ My Scenes', async ({ page }) => {
  await mockAuthAndStageApi(page, { authenticated: true, initialProfile: null });
  await page.goto('/builder');

  await expect(page.getByTestId('stage-empty-state')).toBeVisible();
  await expect(page.getByTestId('stage-empty-cta-btn')).toContainText(
    'Choose a preset to create your first block',
  );
  await expect(page.getByTestId('stage-scene-action-scn_draft')).toHaveAttribute('href', '/scenes/scn_draft');
  await expect(page.getByTestId('stage-scene-action-scn_draft')).toHaveText('Publish in Studio →');

  await page.getByTestId('stage-scene-action-scn_tilt').click();
  await expect(page.getByTestId('stage-empty-state')).toHaveCount(0);
  await expect(page.getByTestId('stage-bento-grid')).toBeVisible();
  await expect(page.getByTestId('stage-block-card-scn_tilt')).toBeVisible();
  await expect(page.getByTestId('stage-scene-action-scn_tilt')).toHaveText('In Stage');
});

test('S4 /builder: chọn span 1x1->2x1->2x2, sắp xếp thứ tự, validate inline, hạn mức 3/3 và Publish', async ({
  page,
}) => {
  const capturedPuts: UpsertStageProfileRequest[] = [];
  await mockAuthAndStageApi(page, {
    authenticated: true,
    initialProfile: null,
    onPut: (body) => capturedPuts.push(body),
  });
  await page.goto('/builder');

  await page.getByTestId('stage-scene-action-scn_tilt').click();
  await page.getByTestId('stage-scene-action-scn_polaroid').click();

  await page.getByTestId('stage-block-span-scn_tilt-2x1').click();
  await expect(page.getByTestId('stage-block-card-scn_tilt')).toHaveAttribute('data-grid-span', '2x1');
  await page.getByTestId('stage-block-span-scn_tilt-2x2').click();
  await expect(page.getByTestId('stage-block-card-scn_tilt')).toHaveAttribute('data-grid-span', '2x2');

  await page.getByTestId('stage-block-up-scn_polaroid').click();
  await expect(page.getByTestId('stage-block-order-scn_polaroid')).toContainText('#1');
  await expect(page.getByTestId('stage-block-order-scn_tilt')).toContainText('#2');
  await page.getByTestId('stage-block-down-scn_polaroid').click();
  await expect(page.getByTestId('stage-block-order-scn_tilt')).toContainText('#1');

  const urlInput = page.getByTestId('stage-block-url-scn_tilt');
  await urlInput.fill('javascript:alert(1)');
  await expect(page.getByTestId('stage-block-url-error-scn_tilt')).toContainText('ERR_UNSAFE_TARGET_URL');
  await urlInput.fill('https://github.com/minh');
  await expect(page.getByTestId('stage-block-url-error-scn_tilt')).toHaveCount(0);

  const handleInput = page.getByTestId('stage-handle-input');
  await handleInput.fill('Studio');
  await expect(page.getByTestId('stage-handle-error')).toContainText('ERR_HANDLE_RESERVED_OR_TAKEN');
  await handleInput.fill('minh-design');
  await expect(page.getByTestId('stage-handle-error')).toHaveCount(0);

  await page.getByTestId('stage-scene-action-scn_glitch').click();
  await expect(page.getByTestId('stage-quota-limit-banner')).toContainText('3/3 blocks used on Free plan');
  await expect(page.getByTestId('stage-scene-action-scn_win95')).toBeDisabled();
  await expect(page.getByTestId('stage-scene-action-scn_win95')).toHaveText('Quota reached');

  await expect(page.getByTestId('stage-copy-link-btn')).toBeDisabled();
  await page.getByTestId('stage-publish-btn').click();
  await expect(page.getByTestId('stage-builder-notice')).toContainText('/stages/minh-design');
  expect(capturedPuts).toHaveLength(1);
  expect(capturedPuts[0]?.handle).toBe('minh-design');
  expect(capturedPuts[0]?.targetStatus).toBe('published');
  expect(capturedPuts[0]?.blocks).toEqual([
    { sceneId: 'scn_tilt', gridSpan: '2x2', orderIndex: 0, targetUrl: 'https://github.com/minh' },
    { sceneId: 'scn_polaroid', gridSpan: '1x1', orderIndex: 1, targetUrl: null },
    { sceneId: 'scn_glitch', gridSpan: '1x1', orderIndex: 2, targetUrl: null },
  ]);
  await expect(page.getByTestId('stage-copy-link-btn')).toBeEnabled();
  await expect(page.getByTestId('stage-view-live-link')).toHaveAttribute('href', '/stages/minh-design');
});

test('S4 /builder: responsive 360px & 390px không tràn ngang, touch >= 44px và link nav từ / và /studio', async ({
  page,
}) => {
  await mockAuthAndStageApi(page, { authenticated: true, initialProfile: null });
  await page.route('**/api/v1/scene-presets', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        items: BATCH1_SCENE_PRESETS.map((p) => ({
          id: p.id,
          slug: p.slug,
          name: p.nameEn,
          category: p.category,
          tier: p.tier,
          status: p.status,
          schemaVersion: p.schemaVersion,
          thumbnailUrl: null,
          heroKeyframe: p.heroKeyframe,
          parameterGroups: p.parameterGroups,
        })),
      }),
    });
  });

  for (const vp of [
    { width: 360, height: 780 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(vp);
    await page.goto('/builder');
    await page.getByTestId('stage-scene-action-scn_tilt').click();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);
    for (const tid of [
      'stage-publish-btn',
      'stage-save-draft-btn',
      'stage-hide-footer-toggle',
      'stage-block-up-scn_tilt',
      'stage-scene-action-scn_polaroid',
    ]) {
      const box = await page.getByTestId(tid).boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
  }

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page.getByTestId('catalog-builder-link').click();
  await expect(page).toHaveURL(/\/builder$/);

  await page.goto('/studio/3d-tilt-card');
  await page.getByTestId('studio-builder-link').click();
  await expect(page).toHaveURL(/\/builder$/);
});
