import { EN_MODERATION_MESSAGES, type InterfaceLocale } from '@vibestage/contracts/i18n';
import { createWebTranslator, resolveActiveWebLocale } from '@web/shared/i18n/webI18n.js';
import { handleSpaLinkClick } from '@web/shared/routing/appRoute.js';
import type { AdminModerationViewState } from '../../../application/orchestrateAdminModeration.js';
import type { ModerationApiPort, ModerationReportStatus } from '../../../application/ports/moderationPort.js';
import { useAdminModeration } from '../../../application/useAdminModeration.js';
import { createHttpModerationAdapter } from '../../../infrastructure/httpModerationAdapter.js';
import { AdminModerationDetailPanel } from './AdminModerationDetailPanel.js';
import './AdminModerationPage.css';
import { AdminModerationQueueTable } from './AdminModerationQueueTable.js';

const DEFAULT_PORT = createHttpModerationAdapter();
const SKELETON_ROWS = [0, 1, 2, 3, 4] as const;
const STATUS_TABS: ReadonlyArray<
  readonly [ModerationReportStatus, 'tabOpen' | 'tabSuspended' | 'tabDismissed']
> = [
  ['open', 'tabOpen'],
  ['actioned_suspended', 'tabSuspended'],
  ['dismissed', 'tabDismissed'],
];

interface AdminModerationPageProps {
  readonly search?: string;
  readonly port?: ModerationApiPort;
  readonly initialState?: AdminModerationViewState;
  readonly nowMs?: number;
}

function AdminTopbar({ locale }: { readonly locale: InterfaceLocale }) {
  const t = createWebTranslator(EN_MODERATION_MESSAGES, locale);
  return (
    <header className="vs-mod-topbar">
      <div className="vs-mod-topbar__in">
        <div className="vs-mod-brand">
          <span className="vs-mod-brand__mark" aria-hidden="true" />
          <span className="vs-mod-brand__name">VibeStage</span>
          <span className="vs-mod-pill">{t('pageEyebrow')}</span>
        </div>
        <a className="vs-mod-back" href="/" onClick={(e) => handleSpaLinkClick(e, '/')}>
          {t('backHomeLink')}
        </a>
      </div>
    </header>
  );
}

function AdminForbiddenView(p: { readonly code: string; readonly locale: InterfaceLocale }) {
  const t = createWebTranslator(EN_MODERATION_MESSAGES, p.locale);
  return (
    <div className="vs-mod-page" data-theme="dark">
      <main className="vs-mod-center">
        <section className="vs-mod-state-card" data-testid="admin-moderation-forbidden">
          <span className="vs-mod-pill vs-mod-pill--danger">{t('forbiddenCode', { code: p.code })}</span>
          <h1 className="vs-mod-state-title">{t('forbiddenTitle')}</h1>
          <p className="vs-mod-muted">{t('forbiddenDescription')}</p>
          <a className="vs-mod-btn vs-mod-btn--accent" href="/" onClick={(e) => handleSpaLinkClick(e, '/')}>
            {t('backHomeLink')}
          </a>
        </section>
      </main>
    </div>
  );
}

function AdminQueueHeader(p: {
  readonly locale: InterfaceLocale;
  readonly statusFilter: ModerationReportStatus;
  readonly loading: boolean;
  readonly onFilter: (next: ModerationReportStatus) => void;
  readonly onRefresh: () => void;
}) {
  const t = createWebTranslator(EN_MODERATION_MESSAGES, p.locale);
  return (
    <div className="vs-mod-header">
      <div>
        <h1 className="vs-mod-title">{t('pageTitle')}</h1>
        <p className="vs-mod-muted">{t('pageSubtitle')}</p>
      </div>
      <div className="vs-mod-controls">
        <div className="vs-mod-tabs" role="group" aria-label={t('filterAriaLabel')}>
          {STATUS_TABS.map(([status, key]) => (
            <button
              key={status}
              type="button"
              aria-pressed={p.statusFilter === status}
              className={`vs-mod-tab${p.statusFilter === status ? ' vs-mod-tab--on' : ''}`}
              data-testid={`admin-filter-${status}`}
              onClick={() => p.onFilter(status)}
            >
              {t(key)}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="vs-mod-btn"
          disabled={p.loading}
          data-testid="admin-refresh-btn"
          onClick={p.onRefresh}
        >
          {p.loading ? t('refreshingButton') : t('refreshButton')}
        </button>
      </div>
    </div>
  );
}

function AdminNonReadyState(p: {
  readonly locale: InterfaceLocale;
  readonly viewState: AdminModerationViewState;
  readonly statusFilter: ModerationReportStatus;
  readonly onRefresh: () => void;
}) {
  const t = createWebTranslator(EN_MODERATION_MESSAGES, p.locale);
  if (p.viewState.status === 'loading') {
    return (
      <div
        className="vs-mod-skeleton"
        aria-busy="true"
        aria-label={t('loadingAriaLabel')}
        data-testid="admin-moderation-loading"
      >
        {SKELETON_ROWS.map((idx) => (
          <div key={idx} className="vs-mod-skeleton__row" data-testid="admin-moderation-skeleton-row" />
        ))}
      </div>
    );
  }
  if (p.viewState.status === 'error') {
    return (
      <section className="vs-mod-state-card" role="alert" data-testid="admin-moderation-error">
        <h2 className="vs-mod-state-title">{t('loadErrorTitle')}</h2>
        <p className="vs-mod-muted">{p.viewState.message}</p>
        <button type="button" className="vs-mod-btn vs-mod-btn--accent" onClick={p.onRefresh}>
          {t('retryButton')}
        </button>
      </section>
    );
  }
  return (
    <section className="vs-mod-empty" data-testid="admin-moderation-empty">
      <span className="vs-mod-empty__dot" aria-hidden="true" />
      <h2 className="vs-mod-state-title">
        {p.statusFilter === 'open' ? t('emptyOpenTitle') : t('emptyResolvedTitle')}
      </h2>
      <p className="vs-mod-muted">
        {p.statusFilter === 'open' ? t('emptyOpenDescription') : t('emptyResolvedDescription')}
      </p>
    </section>
  );
}

// Màn hình S9 Kiểm duyệt Quản trị (/admin/moderation): Split Workbench theo Stitch S9, chỉ hiển thị dữ liệu thật E5-S1-T2.
export function AdminModerationPage({
  search = '',
  port = DEFAULT_PORT,
  initialState,
  nowMs,
}: AdminModerationPageProps) {
  const locale = resolveActiveWebLocale(search);
  const state = useAdminModeration(port, locale, initialState, nowMs);

  if (state.viewState.status === 'forbidden') {
    return <AdminForbiddenView code={state.viewState.code} locale={locale} />;
  }

  const hasItems = state.viewState.status === 'ready' && state.viewState.items.length > 0;
  return (
    <div className="vs-mod-page" data-theme="dark" data-testid="admin-moderation-page">
      <AdminTopbar locale={locale} />
      <main className="vs-mod-main">
        <AdminQueueHeader
          locale={locale}
          statusFilter={state.statusFilter}
          loading={state.viewState.status === 'loading'}
          onFilter={state.setStatusFilter}
          onRefresh={state.refresh}
        />
        {hasItems && state.viewState.status === 'ready' ? (
          <div className="vs-mod-workbench">
            <AdminModerationQueueTable
              items={state.viewState.items}
              selectedId={state.selectedReport?.id ?? null}
              locale={locale}
              nowMs={state.nowMs}
              onSelect={state.selectReport}
            />
            <AdminModerationDetailPanel
              report={state.selectedReport}
              locale={locale}
              resolutionNote={state.resolutionNote}
              submittingDecision={state.submittingDecision}
              feedback={state.feedback}
              onNoteChange={state.setResolutionNote}
              onResolve={(decision) => void state.resolveSelected(decision)}
            />
          </div>
        ) : (
          <AdminNonReadyState
            locale={locale}
            viewState={state.viewState}
            statusFilter={state.statusFilter}
            onRefresh={state.refresh}
          />
        )}
      </main>
    </div>
  );
}
