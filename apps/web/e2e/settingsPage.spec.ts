import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'];

const AUTH_SESSION = {
  authenticated: true,
  user: {
    id: 'usr_s8',
    email: 'minh@studio.dev',
    displayName: 'Minh Tran',
    avatarUrl: null,
    subscriptionPlan: 'free',
    preferredLocale: 'en',
    createdAt: '2026-12-01T00:00:00.000Z',
  },
  pendingRegistration: null,
};

const STAGE_ME = {
  profile: {
    id: 'prf_s8',
    ownerId: 'usr_s8',
    handle: 'minh-design',
    displayName: 'Minh Studio',
    bio: 'Interactive 3D cards',
    hideFooterBadge: false,
    ogPosterR2Key: null,
    ogPosterUrl: null,
    status: 'published',
    viewCount: 1248,
    blocks: [
      {
        id: 'b1',
        sceneId: 's1',
        gridSpan: '1x1',
        orderIndex: 0,
        targetUrl: null,
        status: 'published',
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    ],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  profileViews: 1248,
  scenes: [
    {
      sceneId: 's1',
      title: 'Tilt Card',
      presetId: 'preset_3d_tilt',
      status: 'published',
      remixCount: 14,
      posterUrl: null,
    },
    {
      sceneId: 's2',
      title: 'Glass Stack',
      presetId: 'preset_glass_stack',
      status: 'draft',
      remixCount: 5,
      posterUrl: null,
    },
  ],
};

async function assertZeroAxe(page: Page, label: string) {
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  const violations = results.violations.map((v) => `${v.id} (${v.nodes.length})`);
  expect(violations, `${label} phải đạt 0 vi phạm WCAG 2.2 AA`).toEqual([]);
}

async function setupSettingsRoutes(page: Page) {
  const state = {
    sessionCalls: 0,
    stageCalls: 0,
    proIntentCalls: 0,
    exportCalls: 0,
    deletePayload: null as Record<string, unknown> | null,
  };
  await page.route('**/api/v1/auth/session', (r) => {
    state.sessionCalls += 1;
    return r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ...AUTH_SESSION,
        ...(state.proIntentCalls > 0 ? { proIntentRecorded: true } : {}),
      }),
    });
  });
  await page.route('**/api/v1/stage-profiles/me', (r) => {
    state.stageCalls += 1;
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(STAGE_ME) });
  });
  await page.route('**/api/v1/events', (r) => {
    state.proIntentCalls += 1;
    return r.fulfill({
      status: 202,
      contentType: 'application/json',
      body: JSON.stringify({ accepted: 1, dropped: 0 }),
    });
  });
  await page.route('**/api/v1/accounts/me/export', (r) => {
    state.exportCalls += 1;
    return r.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'content-disposition': 'attachment; filename="vibestage-account-export.json"' },
      body: JSON.stringify({ exportedAt: '2026-12-03T12:00:00.000Z', account: { id: 'usr_s8' } }),
    });
  });
  await page.route('**/api/v1/accounts/me', async (route) => {
    state.deletePayload = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ deleted: true }),
    });
  });
  await page.route('**/api/v1/presets**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [] }) }),
  );
  return state;
}

test('S8 /settings: chuyển hướng /login khi chưa đăng nhập', async ({ page }) => {
  await page.route('**/api/v1/auth/session', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ authenticated: false, user: null, pendingRegistration: null }),
    }),
  );
  await page.goto('/settings');
  await expect(page).toHaveURL(/\/login\?next=%2Fsettings/u);
  await expect(page.getByRole('link', { name: /Back to Studio/i })).toHaveAttribute('href', '/studio');
});

test('S8 /settings: đủ 4 thẻ, fake-door Pro 1 lần, Export JSON, khóa nút khi gõ sai DELETE & xóa cứng về /', async ({
  page,
}) => {
  const mock = await setupSettingsRoutes(page);
  await page.goto('/settings');
  await expect(page.getByTestId('settings-page')).toBeVisible();
  await expect(page.getByTestId('settings-stats-grid')).toContainText('1,248');
  await expect(page.getByTestId('settings-stats-grid')).toContainText('19');
  await assertZeroAxe(page, 'S8 Settings Desktop');

  // Chuyển EN/VI không gọi lại API phiên & thống kê, đồng thời cập nhật nhãn EN:
  const beforeSessionCalls = mock.sessionCalls;
  const beforeStageCalls = mock.stageCalls;
  await page.getByTestId('settings-lang-vi').click();
  await expect(page.getByTestId('settings-lang-en')).toHaveText('EN');
  expect(mock.sessionCalls).toBe(beforeSessionCalls);
  expect(mock.stageCalls).toBe(beforeStageCalls);
  await page.getByTestId('settings-lang-en').click();
  await expect(page.getByTestId('settings-lang-en')).toHaveText('EN (Active)');

  // Fake-door Pro ghi pro_intent_clicked 1 lần và chuyển sang trạng thái priority list:
  await page.getByTestId('settings-upgrade-pro-btn').click();
  await expect(page.getByTestId('settings-pro-recorded-banner')).toContainText('priority list');
  expect(mock.proIntentCalls).toBe(1);

  // Tải JSON export:
  await page.getByTestId('settings-export-btn').click();
  await expect(page.getByTestId('settings-export-feedback')).toBeVisible();
  expect(mock.exportCalls).toBe(1);

  // Mobile 390px không tràn ngang:
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1440, height: 900 });

  // Nhập sai "delete" nút xóa vẫn bị khóa; nhập đúng "DELETE" gửi DELETE & về /:
  const delInput = page.getByTestId('settings-delete-input');
  const delBtn = page.getByTestId('settings-delete-btn');
  await delInput.fill('delete');
  await expect(delBtn).toBeDisabled();
  await delInput.fill('DELETE');
  await expect(delBtn).toBeEnabled();
  await delBtn.click();
  await expect(page).toHaveURL(/\/$/u);
  expect(mock.deletePayload).toEqual({ confirmationText: 'DELETE' });
});
