import { expect, test, type Page } from '@playwright/test';
import type { MyStageProfileResponse, SceneDto, ScenePosterDto, StageProfileDto } from '@vibestage/contracts';
import { BATCH1_SCENE_PRESETS } from '@vibestage/scene-engine';

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
  'base64',
);

const MOCK_USER = {
  id: 'usr_e2e_minh',
  email: 'minh@studio.example',
  displayName: 'Minh Tran',
  avatarUrl: null,
  subscriptionPlan: 'free' as const,
  preferredLocale: 'en' as const,
  createdAt: '2026-12-01T00:00:00.000Z',
};

interface MockLifecycleState {
  scenes: SceneDto[];
  readonly patchLogs: { readonly sceneId: string; readonly contentType: string; readonly rawBody: string }[];
}

function makePoster(r2Key: string, contentHash: string): ScenePosterDto {
  return {
    r2Key,
    url: `/media/${r2Key}`,
    contentHash,
    width: 1200,
    height: 675,
    updatedAt: '2026-12-02T12:00:00.000Z',
  };
}

function makeScene(
  id: string,
  presetId: string,
  title: string,
  status: 'published' | 'draft',
  extra?: Pick<SceneDto, 'parameters' | 'poster'>,
): SceneDto {
  return {
    id,
    ownerId: MOCK_USER.id,
    presetId,
    schemaVersion: 1,
    title,
    parameters: extra?.parameters ?? {},
    cornerSignatureMode: 'platform_badge',
    customSignatureHandle: null,
    allowRemix: true,
    status,
    remixCount: 3,
    poster: extra?.poster ?? null,
    createdAt: '2026-12-01T08:00:00.000Z',
    updatedAt: '2026-12-01T09:00:00.000Z',
  };
}

function createInitialState(): MockLifecycleState {
  return {
    patchLogs: [],
    scenes: [
      makeScene('scn_tilt', 'preset_3d_tilt', '3D Glass Tilt Card', 'published', {
        parameters: { headline: 'Original 3D Card' },
        poster: makePoster('posters/scn_tilt-v1.webp', 'hash_v1'),
      }),
      makeScene('scn_glitch', 'preset_glitch_type', 'Cyber Glitch Hero', 'published'),
      makeScene('scn_polaroid', 'preset_polaroid', 'Polaroid Film Stack', 'published'),
      makeScene('scn_draft', 'preset_kinetic', 'Kinetic Type Draft', 'draft'),
    ],
  };
}

function makeInitialProfile(): StageProfileDto {
  const ts = '2026-12-01T10:00:00.000Z';
  return {
    id: 'prf_e2e_1',
    ownerId: MOCK_USER.id,
    handle: 'minh-design',
    displayName: 'Minh Tran',
    bio: 'Interactive 3D portfolio',
    hideFooterBadge: false,
    ogPosterR2Key: null,
    ogPosterUrl: null,
    status: 'published',
    viewCount: 64,
    blocks: [
      {
        id: 'blk_1',
        sceneId: 'scn_tilt',
        gridSpan: '2x1',
        orderIndex: 0,
        targetUrl: 'https://github.com/minh',
        status: 'published',
        createdAt: ts,
      },
      {
        id: 'blk_2',
        sceneId: 'scn_glitch',
        gridSpan: '1x1',
        orderIndex: 1,
        targetUrl: null,
        status: 'published',
        createdAt: ts,
      },
    ],
    createdAt: ts,
    updatedAt: '2026-12-02T10:00:00.000Z',
  };
}

const jsonReply = (body: unknown, status = 200) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body),
});

async function mockSceneCrudRoute(page: Page, state: MockLifecycleState): Promise<void> {
  await page.route('**/api/v1/scenes/*', async (route) => {
    const sceneId = route.request().url().split('/').pop()?.split('?')[0] ?? '';
    const idx = state.scenes.findIndex((s) => s.id === sceneId);
    if (idx < 0)
      return route.fulfill(jsonReply({ error: { code: 'ERR_NOT_FOUND', message: 'Not found' } }, 404));
    const current = state.scenes[idx]!;
    if (route.request().method() === 'GET') return route.fulfill(jsonReply(current));
    const contentType = route.request().headers()['content-type'] ?? '';
    const rawBody = route.request().postDataBuffer()?.toString('utf8') ?? '';
    state.patchLogs.push({ sceneId, contentType, rawBody });
    const isMultipart = contentType.includes('multipart/form-data');
    const next: SceneDto = isMultipart
      ? {
          ...current,
          status: 'published',
          poster: makePoster(`posters/${sceneId}-v2.webp`, 'hash_v2'),
          updatedAt: '2026-12-02T12:00:00.000Z',
        }
      : { ...current, status: 'draft', updatedAt: '2026-12-02T12:05:00.000Z' };
    state.scenes[idx] = next;
    await route.fulfill(jsonReply(next));
  });
}

async function mockLifecycleRoutes(page: Page, state: MockLifecycleState): Promise<void> {
  await page.route('**/media/**', (r) =>
    r.fulfill({ status: 200, contentType: 'image/png', body: TINY_PNG }),
  );
  await page.route('**/api/v1/auth/session', (r) =>
    r.fulfill(jsonReply({ authenticated: true, user: MOCK_USER, pendingRegistration: null })),
  );
  await page.route('**/api/v1/scene-presets', (r) =>
    r.fulfill(
      jsonReply({
        items: BATCH1_SCENE_PRESETS.map(({ nameEn, ...p }) => ({ ...p, name: nameEn, thumbnailUrl: null })),
      }),
    ),
  );
  await page.route('**/api/v1/stage-profiles/me', (r) => {
    const payload: MyStageProfileResponse = {
      profile: makeInitialProfile(),
      profileViews: 64,
      scenes: state.scenes.map((s) => ({
        sceneId: s.id,
        title: s.title,
        presetId: s.presetId,
        status: s.status,
        remixCount: s.remixCount,
        posterUrl: s.poster?.url ?? null,
      })),
    };
    return r.fulfill(jsonReply(payload));
  });
  await mockSceneCrudRoute(page, state);
}

test('E4-S1-T3 (TC-017): ScenePickerModal thêm cảnh published, lọc Draft, đóng Escape trả focus', async ({
  page,
}) => {
  const state = createInitialState();
  await mockLifecycleRoutes(page, state);
  await page.goto('/builder');

  const addSlotBtn = page.getByTestId('stage-add-slot-btn');
  await addSlotBtn.click();
  const dialog = page.getByTestId('scene-picker-modal');
  await expect(dialog).toBeVisible();

  await page.getByTestId('scene-picker-add-scn_polaroid').click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('stage-block-card-scn_polaroid')).toBeVisible();

  await page.getByTestId('stage-block-remove-scn_polaroid').click();
  await addSlotBtn.click();
  await expect(dialog).toBeVisible();
  await page.getByTestId('scene-picker-tab-draft').click();
  await expect(page.getByTestId('scene-picker-studio-scn_draft')).toHaveAttribute(
    'href',
    '/scenes/scn_draft',
  );

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(addSlotBtn).toBeFocused();
});

test('E4-S1-T3 (TC-018, TC-019): Edit in Studio cập nhật poster mới, Revert to Draft & Unpublish trên /builder', async ({
  page,
}) => {
  const state = createInitialState();
  await mockLifecycleRoutes(page, state);
  await page.goto('/builder');

  await page.getByTestId('stage-scene-edit-scn_tilt').click();
  await expect(page).toHaveURL(/\/scenes\/scn_tilt$/);
  await expect(page.getByTestId('studio-saved-scene-status')).toHaveText('PUBLISHED');
  await expect(page.locator('#studio-param-headline')).toHaveValue('Original 3D Card');

  await page.locator('#studio-param-headline').fill('Updated 3D Headline');
  await page.getByTestId('studio-save-scene-btn').click();
  await expect(page.locator('.vs-poster-card__img')).toHaveAttribute(
    'src',
    '/media/posters/scn_tilt-v2.webp',
  );
  expect(state.patchLogs[0]?.contentType).toContain('multipart/form-data');
  expect(state.patchLogs[0]?.rawBody).toContain('name="poster"');

  await page.getByTestId('studio-unpublish-scene-btn').click();
  await expect(page.getByTestId('studio-saved-scene-status')).toHaveText('DRAFT');
  expect(state.patchLogs[1]?.contentType).toContain('application/json');
  expect(JSON.parse(state.patchLogs[1]?.rawBody ?? '{}')).toEqual({ targetStatus: 'draft' });

  await page.getByTestId('studio-manage-builder-link').click();
  await expect(page).toHaveURL(/\/builder$/);
  await expect(page.getByTestId('stage-block-status-scn_tilt')).toHaveText('DRAFT · HIDDEN');
  await expect(page.getByTestId('stage-block-hidden-scn_tilt')).toContainText('Hidden on public stage');

  await page.getByTestId('stage-scene-unpublish-scn_glitch').click();
  await expect(page.getByTestId('stage-block-status-scn_glitch')).toHaveText('DRAFT · HIDDEN');
  await expect(page.getByTestId('stage-block-hidden-scn_glitch')).toBeVisible();
  await expect(page.getByTestId('stage-scene-edit-scn_glitch')).toHaveAttribute('href', '/scenes/scn_glitch');
  expect(state.patchLogs[2]?.sceneId).toBe('scn_glitch');
  expect(JSON.parse(state.patchLogs[2]?.rawBody ?? '{}')).toEqual({ targetStatus: 'draft' });

  await page.getByTestId('stage-publish-btn').click();
  await expect(page.getByTestId('stage-blocks-error')).toContainText('ERR_INVALID_SCENE_PARAMETER');
});
