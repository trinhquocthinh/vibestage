import {
  EN_ADMIN_OPS_MESSAGES,
  EN_MODERATION_MESSAGES,
  type InterfaceLocale,
} from '@vibestage/contracts/i18n';
import { createWebTranslator } from '@web/shared/i18n/webI18n.js';
import {
  formatPercentRatio,
  formatSignupSourcesSummary,
  isWeeklyFunnelEmpty,
  type AsyncPanelState,
} from '../../../application/orchestrateAdminOps.js';
import type { WeeklyFunnelPointView, WeeklyMetricsView } from '../../../application/ports/adminOpsPort.js';
import './AdminOpsPanels.css';

const SKELETON_ROWS = [0, 1, 2, 3] as const;

interface AdminWeeklyFunnelPanelProps {
  readonly locale: InterfaceLocale;
  readonly state: AsyncPanelState<WeeklyMetricsView>;
  readonly onRefresh: () => void;
}

function WeeklyKpiCards({
  latest,
  locale,
}: {
  readonly latest: WeeklyFunnelPointView;
  readonly locale: InterfaceLocale;
}) {
  const t = createWebTranslator(EN_ADMIN_OPS_MESSAGES, locale);
  return (
    <div className="vs-ops-kpi-grid" data-testid="weekly-funnel-kpis">
      <article className="vs-ops-kpi">
        <span className="vs-ops-kpi__label">{t('kpiActivationLabel')}</span>
        <strong className="vs-ops-kpi__val">{formatPercentRatio(latest.activationRate60s)}</strong>
        <span className="vs-mod-muted vs-ops-num">
          {t('kpiActivationSub', { activated: latest.activated60sSessions, opened: latest.openedSessions })}
        </span>
      </article>
      <article className="vs-ops-kpi">
        <span className="vs-ops-kpi__label">{t('kpiSignupsLabel')}</span>
        <strong className="vs-ops-kpi__val">{latest.totalSignups}</strong>
        <span className="vs-mod-muted vs-ops-num">
          {t('kpiViralSub', { viral: latest.viralSignups, rate: formatPercentRatio(latest.viralSignupRate) })}
        </span>
      </article>
      <article className="vs-ops-kpi">
        <span className="vs-ops-kpi__label">{t('kpiProIntentLabel')}</span>
        <strong className="vs-ops-kpi__val">{latest.proIntentCount}</strong>
        <span className="vs-mod-muted">{t('kpiProIntentSub')}</span>
      </article>
    </div>
  );
}

function WeeklyFunnelTable({
  weeks,
  locale,
}: {
  readonly weeks: readonly WeeklyFunnelPointView[];
  readonly locale: InterfaceLocale;
}) {
  const t = createWebTranslator(EN_ADMIN_OPS_MESSAGES, locale);
  const newestFirst = [...weeks].reverse();
  return (
    <div className="vs-mod-table-wrap">
      <table className="vs-mod-table vs-ops-table" data-testid="weekly-funnel-table">
        <thead>
          <tr>
            <th>{t('colWeekStart')}</th>
            <th>{t('colOpened')}</th>
            <th>{t('colActivated60s')}</th>
            <th>{t('colSignups')}</th>
            <th>{t('colViralShare')}</th>
            <th>{t('colSources')}</th>
            <th>{t('colProIntent')}</th>
          </tr>
        </thead>
        <tbody>
          {newestFirst.map((w) => (
            <tr key={w.weekStartUtc} className="vs-mod-row">
              <td className="vs-ops-num">{w.weekStartUtc.slice(0, 10)}</td>
              <td className="vs-ops-num">{w.openedSessions}</td>
              <td className="vs-ops-num">
                {w.activated60sSessions} ({formatPercentRatio(w.activationRate60s)})
              </td>
              <td className="vs-ops-num">{w.totalSignups}</td>
              <td className="vs-ops-num">
                {w.viralSignups} ({formatPercentRatio(w.viralSignupRate)})
              </td>
              <td className="vs-ops-wrap-cell vs-mod-muted">{formatSignupSourcesSummary(w.signupSources)}</td>
              <td className="vs-ops-num">{w.proIntentCount}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Tab Weekly Funnel trên S9: 3 thẻ KPI tuần mới nhất + bảng số 8 tuần tabular-nums, không vẽ biểu đồ phức tạp (DC §5 S9).
export function AdminWeeklyFunnelPanel(p: AdminWeeklyFunnelPanelProps) {
  const t = createWebTranslator(EN_ADMIN_OPS_MESSAGES, p.locale);
  const tMod = createWebTranslator(EN_MODERATION_MESSAGES, p.locale);
  const loading = p.state.status === 'loading' || p.state.status === 'idle';

  return (
    <section className="vs-ops-section" data-testid="admin-weekly-funnel-panel">
      <div className="vs-mod-header">
        <div>
          <h1 className="vs-mod-title">{t('funnelTitle')}</h1>
          <p className="vs-mod-muted">{t('funnelSubtitle')}</p>
        </div>
        <button
          type="button"
          className="vs-mod-btn"
          disabled={loading}
          data-testid="weekly-funnel-refresh-btn"
          onClick={p.onRefresh}
        >
          {loading ? tMod('refreshingButton') : tMod('refreshButton')}
        </button>
      </div>
      {loading ? (
        <div
          className="vs-mod-skeleton"
          aria-busy="true"
          aria-label={t('funnelLoadingAria')}
          data-testid="weekly-funnel-loading"
        >
          {SKELETON_ROWS.map((i) => (
            <div key={i} className="vs-mod-skeleton__row" />
          ))}
        </div>
      ) : p.state.status === 'error' ? (
        <section className="vs-mod-state-card" role="alert" data-testid="weekly-funnel-error">
          <h2 className="vs-mod-state-title">{t('funnelLoadErrorTitle')}</h2>
          <p className="vs-mod-muted">{p.state.message}</p>
          <button type="button" className="vs-mod-btn vs-mod-btn--accent" onClick={p.onRefresh}>
            {tMod('retryButton')}
          </button>
        </section>
      ) : isWeeklyFunnelEmpty(p.state.data) || p.state.data.weeks.length === 0 ? (
        <section className="vs-mod-empty" data-testid="weekly-funnel-empty">
          <h2 className="vs-mod-state-title">{t('funnelEmptyTitle')}</h2>
          <p className="vs-mod-muted">{t('funnelEmptyDescription')}</p>
        </section>
      ) : (
        <>
          <WeeklyKpiCards latest={p.state.data.weeks[p.state.data.weeks.length - 1]!} locale={p.locale} />
          <WeeklyFunnelTable weeks={p.state.data.weeks} locale={p.locale} />
        </>
      )}
    </section>
  );
}
