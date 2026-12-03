import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import type { AdminAbuseReportItemDto, PublicStageViewDto } from '@vibestage/contracts';

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'];
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
  'base64',
);

const MOCK_STAGE: PublicStageViewDto = {
  handle: 'reportable-minh',
  displayName: 'Minh Design',
  bio: 'Interactive 3D cards & motion studio.',
  showFooterBadge: false,
  ogPosterUrl: null,
  blocks: [
    {
      id: 'blk_1',
      sceneId: 'scn_1',
      title: 'Glass Card',
      presetId: 'preset_3d_tilt',
      presetSlug: '3d-tilt-card',
      presetTier: 'free',
      schemaVersion: 1,
      parameters: { headline: 'Hello' },
      allowRemix: true,
      gridSpan: '2x1',
      orderIndex: 0,
      targetUrl: 'https://github.com/minh',
      posterUrl: '/media/posters/p1.png',
      posterWidth: 1080,
      posterHeight: 675,
    },
  ],
};

function makeAdminReport(overrides: Partial<AdminAbuseReportItemDto> = {}): AdminAbuseReportItemDto {
  const createdAt = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
  const slaDeadlineAt = new Date(Date.now() + 22 * 60 * 60 * 1000).toISOString();
  return {
    id: 'rep_e2e_1',
    targetType: 'stage_profile',
    targetId: 'stg_e2e_1',
    reason: 'phishing',
    details: 'Redirecting users to fake payment page.',
    status: 'open',
    resolutionNote: null,
    resolvedByAdminEmail: null,
    createdAt,
    resolvedAt: null,
    targetLabel: 'phish-demo',
    targetStatus: 'published',
    targetOwnerId: 'usr_e2e_1',
    targetOwnerAccountStatus: 'active',
    slaDeadlineAt,
    ...overrides,
  };
}

async function assertZeroAxe(page: Page, label: string) {
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  const violations = results.violations.map((v) => `${v.id} (${v.nodes.length})`);
  expect(violations, `${label} phải đạt 0 vi phạm WCAG 2.2 AA`).toEqual([]);
}

async function setupReportApiMock(page: Page) {
  await page.route('**/media/**', (r) =>
    r.fulfill({ status: 200, contentType: 'image/png', body: TINY_PNG }),
  );
  await page.route('**/api/v1/stage-profiles/public/reportable-minh', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_STAGE) }),
  );
  let submitCalls = 0;
  const captured: { body: Record<string, unknown> | null } = { body: null };
  await page.route('**/api/v1/abuse-reports', async (route) => {
    submitCalls += 1;
    captured.body = route.request().postDataJSON() as Record<string, unknown>;
    if (submitCalls === 1) {
      await route.fulfill({
        status: 429,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'ERR_RATE_LIMITED', message: 'Too many requests.' } }),
      });
      return;
    }
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'rep_created_1',
        targetType: 'stage_profile',
        targetId: 'stg_1',
        reason: captured.body.reason,
        details: captured.body.details ?? null,
        status: 'open',
        resolutionNote: null,
        resolvedByAdminEmail: null,
        createdAt: new Date().toISOString(),
        resolvedAt: null,
      }),
    });
  });
  return captured;
}

test('S5: nút Report hiện kể cả khi showFooterBadge=false, lazy mở ReportAbuseDialog, xử lý 429 giữ form & gửi thành công', async ({
  page,
}) => {
  const captured = await setupReportApiMock(page);
  await page.goto('/stages/reportable-minh');
  const reportBtn = page.getByTestId('public-stage-report-btn');
  await expect(reportBtn).toBeVisible();
  await expect(page.getByTestId('public-stage-footer-badge')).toHaveCount(0);

  await reportBtn.click();
  const dialog = page.getByTestId('report-abuse-dialog');
  await expect(dialog).toBeVisible();
  await assertZeroAxe(page, 'S5 ReportAbuseDialog');

  await page.getByTestId('report-reason-copyright').check();
  await page.getByTestId('report-details-input').fill('Copied 3D showcase without permission.');
  await page.getByTestId('report-submit-btn').click();

  await expect(page.getByTestId('report-error-alert')).toBeVisible();
  await expect(page.getByTestId('report-details-input')).toHaveValue(
    'Copied 3D showcase without permission.',
  );

  await page.getByTestId('report-submit-btn').click();
  await expect(page.getByTestId('report-success-view')).toBeVisible();
  expect(captured.body).toEqual({
    targetType: 'stage_profile',
    targetId: 'reportable-minh',
    reason: 'copyright',
    details: 'Copied 3D showcase without permission.',
  });

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(reportBtn).toBeFocused();
});

test('S9 /admin/moderation: đủ 4 trạng thái (403, Ready -> Suspend -> Empty), 0 vi phạm Axe và không tràn ngang trên 390px', async ({
  page,
}) => {
  await page.route('**/api/v1/admin/abuse-reports**', (r) =>
    r.fulfill({
      status: 403,
      contentType: 'application/json',
      body: JSON.stringify({ error: { code: 'ERR_FORBIDDEN_ADMIN_ONLY', message: 'Admin only.' } }),
    }),
  );

  await page.goto('/admin/moderation');
  await expect(page.getByTestId('admin-moderation-forbidden')).toBeVisible();
  await expect(page.getByText('Administrator access required')).toBeVisible();
  await assertZeroAxe(page, 'S9 403 Forbidden');

  await page.unroute('**/api/v1/admin/abuse-reports**');
  let openItems: AdminAbuseReportItemDto[] = [makeAdminReport()];
  let resolvedItems: AdminAbuseReportItemDto[] = [];

  await page.route('**/api/v1/admin/abuse-reports?**', (route) => {
    const status = new URL(route.request().url()).searchParams.get('status') ?? 'open';
    const items = status === 'open' ? openItems : status === 'actioned_suspended' ? resolvedItems : [];
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items }) });
  });
  await page.route('**/api/v1/admin/abuse-reports/rep_e2e_1/resolve', async (route) => {
    const body = route.request().postDataJSON() as { decision: string; resolutionNote: string };
    const updated: AdminAbuseReportItemDto = {
      ...openItems[0]!,
      status: 'actioned_suspended',
      resolutionNote: body.resolutionNote,
      resolvedByAdminEmail: 'admin@vibestage.test',
      resolvedAt: new Date().toISOString(),
      targetStatus: 'suspended',
    };
    openItems = [];
    resolvedItems = [updated];
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(updated) });
  });

  await page.goto('/admin/moderation');
  await expect(page.getByTestId('admin-moderation-table')).toBeVisible();
  await expect(page.getByTestId('admin-report-row-rep_e2e_1')).toBeVisible();
  await assertZeroAxe(page, 'S9 Ready Desktop');

  // Bấm lại tab Open đang active KHÔNG được treo ở skeleton, và vùng chạm tab đạt >= 44px:
  const openTab = page.getByTestId('admin-filter-open');
  const openTabBox = await openTab.boundingBox();
  expect(openTabBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  await openTab.click();
  await expect(page.getByTestId('admin-moderation-table')).toBeVisible();
  await expect(page.getByTestId('admin-moderation-loading')).toHaveCount(0);

  // Mobile 390px không tràn ngang:
  await page.setViewportSize({ width: 390, height: 844 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 800 });

  // Thiếu note báo lỗi validation, nhập note rồi bấm Suspend -> chuyển sang Empty state sạch:
  await page.getByTestId('admin-suspend-btn').click();
  await expect(page.getByTestId('admin-action-feedback')).toBeVisible();

  await page.getByTestId('admin-resolution-note-input').fill('Confirmed phishing links on stage.');
  await page.getByTestId('admin-suspend-btn').click();
  await expect(page.getByTestId('admin-moderation-empty')).toBeVisible();
  await expect(page.getByText('All abuse reports have been resolved')).toBeVisible();

  // Chuyển tab Suspended thấy báo cáo vừa khóa:
  await page.getByTestId('admin-filter-actioned_suspended').click();
  await expect(page.getByTestId('admin-report-row-rep_e2e_1')).toBeVisible();
});
