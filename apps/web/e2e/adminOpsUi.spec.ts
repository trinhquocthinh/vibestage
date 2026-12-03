import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import type {
  AdminAbuseReportItemDto,
  AdminAuditLogItemDto,
  AdminWeeklyMetricsResponseDto,
  QuotaPolicySnapshotDto,
} from '@vibestage/contracts';

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'];

function makeReport(overrides: Partial<AdminAbuseReportItemDto> = {}): AdminAbuseReportItemDto {
  return {
    id: 'rep_ops_1',
    targetType: 'stage_profile',
    targetId: 'prf_brand_1',
    reason: 'impersonation',
    details: 'Impersonates verified brand with deceptive CTA.',
    status: 'open',
    resolutionNote: null,
    resolvedByAdminEmail: null,
    createdAt: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
    resolvedAt: null,
    targetLabel: 'brand-clone',
    targetStatus: 'published',
    targetOwnerId: 'usr_bad_1',
    targetOwnerAccountStatus: 'active',
    slaDeadlineAt: new Date(Date.now() + 21 * 3600 * 1000).toISOString(),
    ...overrides,
  };
}

// Khớp đúng seed D1 thật (0001_seed_quota_policies.sql): guest có 0 blocks & 0 uploadBytes.
const INITIAL_QUOTAS: QuotaPolicySnapshotDto[] = [
  {
    plan: 'guest',
    maxDailySocialExports: 3,
    maxActiveStageBlocks: 0,
    maxCarouselSlides: 10,
    maxUploadBytes: 0,
    maxDailyExportsPerNetwork: 30,
    updatedAt: '2026-12-03T08:00:00.000Z',
  },
  {
    plan: 'free',
    maxDailySocialExports: 5,
    maxActiveStageBlocks: 3,
    maxCarouselSlides: 10,
    maxUploadBytes: 5_242_880,
    maxDailyExportsPerNetwork: 15,
    updatedAt: '2026-12-03T08:00:00.000Z',
  },
  {
    plan: 'pro',
    maxDailySocialExports: 50,
    maxActiveStageBlocks: 20,
    maxCarouselSlides: 10,
    maxUploadBytes: 20_971_520,
    maxDailyExportsPerNetwork: 200,
    updatedAt: '2026-12-03T08:00:00.000Z',
  },
];

const FUNNEL_READY: AdminWeeklyMetricsResponseDto = {
  totalEvents: 42,
  weeks: [
    {
      weekStartUtc: '2026-11-23T00:00:00.000Z',
      openedSessions: 12,
      activated60sSessions: 5,
      activationRate60s: 0.4167,
      totalSignups: 4,
      viralSignups: 1,
      viralSignupRate: 0.25,
      signupSources: { direct: 3, remix: 1 },
      proIntentCount: 2,
    },
    {
      weekStartUtc: '2026-11-30T00:00:00.000Z',
      openedSessions: 20,
      activated60sSessions: 11,
      activationRate60s: 0.55,
      totalSignups: 10,
      viralSignups: 6,
      viralSignupRate: 0.6,
      signupSources: { direct: 4, remix: 4, badge: 2 },
      proIntentCount: 7,
    },
  ],
};

const INITIAL_AUDIT: AdminAuditLogItemDto[] = [
  {
    id: 'aud_e2e_1',
    adminEmail: 'admin@vibestage.test',
    action: 'quota_policy_update',
    targetType: 'quota_policy',
    targetId: 'free',
    note: 'Tighten free exports to 2',
    createdAt: '2026-12-03T11:45:00.000Z',
  },
];

async function assertZeroAxe(page: Page, label: string) {
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  const violations = results.violations.map((v) => `${v.id} (${v.nodes.length})`);
  expect(violations, `${label} phải đạt 0 vi phạm WCAG 2.2 AA`).toEqual([]);
}

async function setupReportActionRoutes(page: Page) {
  let reports = [makeReport()];
  await page.route('**/api/v1/admin/abuse-reports**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: reports }) }),
  );
  await page.route('**/api/v1/admin/stage-profiles/prf_brand_1/revoke-handle', async (route) => {
    reports = [makeReport({ targetLabel: 'revoked-brand1', targetStatus: 'draft' })];
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        revoked: true,
        profileId: 'prf_brand_1',
        revokedHandle: 'brand-clone',
        temporaryHandle: 'revoked-brand1',
      }),
    });
  });
  await page.route('**/api/v1/admin/users/usr_bad_1/suspend', async (route) => {
    reports = [
      makeReport({
        targetLabel: 'revoked-brand1',
        targetStatus: 'suspended',
        targetOwnerAccountStatus: 'suspended',
      }),
    ];
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ suspended: true, userId: 'usr_bad_1', blockedIdentityCount: 1 }),
    });
  });
}

async function setupAdminOpsRoutes(page: Page) {
  let quotas = INITIAL_QUOTAS.map((q) => ({ ...q }));
  let auditLogs = [...INITIAL_AUDIT];
  const state = { funnelPayload: FUNNEL_READY, forceAuditForbidden: false };
  await setupReportActionRoutes(page);
  await page.route('**/api/v1/admin/quota-policies', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: quotas }) }),
  );
  await page.route('**/api/v1/admin/quota-policies/*', async (route) => {
    const plan = route.request().url().split('/').pop() as 'guest' | 'free' | 'pro';
    const body = route.request().postDataJSON() as { maxDailySocialExports?: number };
    const idx = quotas.findIndex((q) => q.plan === plan);
    const updated = {
      ...quotas[idx]!,
      maxDailySocialExports: body.maxDailySocialExports ?? quotas[idx]!.maxDailySocialExports,
      updatedAt: '2026-12-03T12:20:00.000Z',
    };
    quotas = quotas.map((q, i) => (i === idx ? updated : q));
    auditLogs = [
      {
        id: `aud_live_${plan}`,
        adminEmail: 'admin@vibestage.test',
        action: 'quota_policy_update',
        targetType: 'quota_policy',
        targetId: plan,
        note: `Updated ${plan}`,
        createdAt: '2026-12-03T12:20:00.000Z',
      },
      ...auditLogs,
    ];
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(updated) });
  });
  await page.route('**/api/v1/admin/metrics/weekly**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(state.funnelPayload) }),
  );
  await page.route('**/api/v1/admin/audit-logs**', (r) =>
    state.forceAuditForbidden
      ? r.fulfill({
          status: 403,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'ERR_FORBIDDEN_ADMIN_ONLY', message: 'Forbidden' } }),
        })
      : r.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ items: auditLogs }),
        }),
  );
  return state;
}

test('S9 Admin Ops: Suspend Account, Revoke Handle, sửa Quota Policies (gồm guest seed 0), Weekly Funnel, đồng bộ Audit Log & 403', async ({
  page,
}) => {
  const mock = await setupAdminOpsRoutes(page);
  await page.goto('/admin/moderation');
  await page.getByTestId('admin-resolution-note-input').fill('Verified trademark & phishing violation.');
  await page.getByTestId('admin-revoke-handle-btn').click();
  await expect(page.getByTestId('admin-action-feedback')).toContainText('revoked-brand1');

  await page.getByTestId('admin-resolution-note-input').fill('Confirmed repeat phishing account.');
  await page.getByTestId('admin-suspend-account-btn').click();
  await expect(page.getByTestId('admin-account-suspended-badge')).toBeVisible();

  // Mở Audit Log trước để cache, sau đó sang Quota Policies sửa guest (3->2 trên seed 0 blocks/0 bytes):
  await page.getByTestId('admin-nav-tab-audit').click();
  await expect(page.getByTestId('audit-log-table')).toContainText('quota_policy:free');
  await assertZeroAxe(page, 'S9 Audit Log');

  await page.getByTestId('admin-nav-tab-quotas').click();
  await expect(page.getByTestId('quota-card-guest')).toBeVisible();
  await page.getByTestId('admin-nav-tab-quotas').click();
  await assertZeroAxe(page, 'S9 Quota Policies');

  await page.getByTestId('quota-input-guest-maxDailySocialExports').fill('2');
  await page.getByTestId('quota-save-guest').click();
  await expect(page.getByTestId('quota-feedback-guest')).toBeVisible();

  // Quay lại Audit Log tự động thấy dòng nhật ký guest mới mà không cần bấm Refresh thủ công:
  await page.getByTestId('admin-nav-tab-audit').click();
  await expect(page.getByTestId('audit-log-table')).toContainText('quota_policy:guest');

  await page.getByTestId('admin-nav-tab-funnel').click();
  await expect(page.getByTestId('weekly-funnel-kpis')).toContainText('55.0%');
  await assertZeroAxe(page, 'S9 Weekly Funnel');

  mock.funnelPayload = { totalEvents: 0, weeks: [] };
  await page.getByTestId('weekly-funnel-refresh-btn').click();
  await expect(page.getByTestId('weekly-funnel-empty')).toContainText('No funnel data for this week yet.');

  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1440, height: 900 });

  mock.forceAuditForbidden = true;
  await page.getByTestId('admin-nav-tab-audit').click();
  await page.getByTestId('audit-log-refresh-btn').click();
  await expect(page.getByTestId('admin-moderation-forbidden')).toBeVisible();
});
