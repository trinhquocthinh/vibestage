import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type {
  AdminAuditLogView,
  QuotaPolicyView,
  WeeklyMetricsView,
} from '../../../application/ports/adminOpsPort.js';
import { AdminAuditLogPanel } from './AdminAuditLogPanel.js';
import { AdminQuotaPoliciesPanel } from './AdminQuotaPoliciesPanel.js';
import { AdminWeeklyFunnelPanel } from './AdminWeeklyFunnelPanel.js';

const SAMPLE_POLICIES: readonly QuotaPolicyView[] = [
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

const SAMPLE_METRICS: WeeklyMetricsView = {
  totalEvents: 24,
  weeks: [
    {
      weekStartUtc: '2026-11-30T00:00:00.000Z',
      openedSessions: 20,
      activated60sSessions: 9,
      activationRate60s: 0.45,
      totalSignups: 8,
      viralSignups: 4,
      viralSignupRate: 0.5,
      signupSources: { direct: 4, remix: 3, badge: 1 },
      proIntentCount: 5,
    },
  ],
};

const SAMPLE_LOGS: readonly AdminAuditLogView[] = [
  {
    id: 'aud_1',
    adminEmail: 'admin@vibestage.test',
    action: 'handle_revoke',
    targetType: 'stage_profile',
    targetId: 'prf_101',
    note: 'brand-clone -> revoked-101: Verified TM notice',
    createdAt: '2026-12-03T11:30:00.000Z',
  },
];

describe('AdminOpsPanels (E5-S1-T3b, S9 Quota Policies / Weekly Funnel / Audit Log)', () => {
  it('AdminQuotaPoliciesPanel hiển thị 3 gói guest/free/pro, 5 ngưỡng và nút Save Policy', () => {
    const html = renderToStaticMarkup(
      <AdminQuotaPoliciesPanel
        locale="en"
        state={{ status: 'ready', data: SAMPLE_POLICIES }}
        savingPlan={null}
        feedbackByPlan={{}}
        onRefresh={vi.fn()}
        onSave={vi.fn()}
      />,
    );
    expect(html).toContain('Quota Policies');
    expect(html).toContain('data-testid="quota-card-guest"');
    expect(html).toContain('data-testid="quota-card-free"');
    expect(html).toContain('data-testid="quota-card-pro"');
    expect(html).not.toContain('aria-invalid="true"');
    expect(html).toContain('Save Policy');
  });

  it('AdminWeeklyFunnelPanel hiển thị đủ 3 KPI, bảng số tabular-nums và trạng thái rỗng theo DC §5 S9', () => {
    const readyHtml = renderToStaticMarkup(
      <AdminWeeklyFunnelPanel
        locale="en"
        state={{ status: 'ready', data: SAMPLE_METRICS }}
        onRefresh={vi.fn()}
      />,
    );
    expect(readyHtml).toContain('60s Activation');
    expect(readyHtml).toContain('45.0%');
    expect(readyHtml).toContain('50.0%');
    expect(readyHtml).toContain('direct: 4');
    expect(readyHtml).toContain('data-testid="weekly-funnel-table"');

    const emptyHtml = renderToStaticMarkup(
      <AdminWeeklyFunnelPanel
        locale="en"
        state={{
          status: 'ready',
          data: { totalEvents: 0, weeks: [] },
        }}
        onRefresh={vi.fn()}
      />,
    );
    expect(emptyHtml).toContain('data-testid="weekly-funnel-empty"');
    expect(emptyHtml).toContain('No funnel data for this week yet.');
  });

  it('AdminAuditLogPanel hiển thị bảng nhật ký quản trị, trạng thái rỗng và lỗi + Retry', () => {
    const readyHtml = renderToStaticMarkup(
      <AdminAuditLogPanel locale="en" state={{ status: 'ready', data: SAMPLE_LOGS }} onRefresh={vi.fn()} />,
    );
    expect(readyHtml).toContain('handle_revoke');
    expect(readyHtml).toContain('admin@vibestage.test');
    expect(readyHtml).toContain('stage_profile:prf_101');

    const errHtml = renderToStaticMarkup(
      <AdminAuditLogPanel
        locale="en"
        state={{ status: 'error', message: 'Audit service down' }}
        onRefresh={vi.fn()}
      />,
    );
    expect(errHtml).toContain('Audit service down');
    expect(errHtml).toContain('Retry');
  });
});
