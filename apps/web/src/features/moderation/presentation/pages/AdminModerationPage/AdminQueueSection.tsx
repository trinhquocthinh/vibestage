import { EN_MODERATION_MESSAGES, type InterfaceLocale } from '@vibestage/contracts/i18n';
import { createWebTranslator } from '@web/shared/i18n/webI18n.js';
import type { AdminModerationViewState } from '../../../application/orchestrateAdminModeration.js';
import type { ModerationReportStatus } from '../../../application/ports/moderationPort.js';
import type { useAdminModeration } from '../../../application/useAdminModeration.js';
import { AdminModerationDetailPanel } from './AdminModerationDetailPanel.js';
import { AdminModerationQueueTable } from './AdminModerationQueueTable.js';

const SKELETON_ROWS = [0, 1, 2, 3, 4] as const;

const STATUS_TABS: ReadonlyArray<
  readonly [ModerationReportStatus, 'tabOpen' | 'tabSuspended' | 'tabDismissed']
> = [
  ['open', 'tabOpen'],
  ['actioned_suspended', 'tabSuspended'],
  ['dismissed', 'tabDismissed'],
];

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

// Tab Abuse Queue của S9: bộ lọc trạng thái + Split Workbench bảng SLA 24h & panel chi tiết thao tác.
export function AdminQueueSection(p: {
  readonly locale: InterfaceLocale;
  readonly state: ReturnType<typeof useAdminModeration>;
}) {
  const { state } = p;
  const hasItems = state.viewState.status === 'ready' && state.viewState.items.length > 0;
  return (
    <>
      <AdminQueueHeader
        locale={p.locale}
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
            locale={p.locale}
            nowMs={state.nowMs}
            onSelect={state.selectReport}
          />
          <AdminModerationDetailPanel
            report={state.selectedReport}
            locale={p.locale}
            resolutionNote={state.resolutionNote}
            submittingAction={state.submittingAction}
            feedback={state.feedback}
            onNoteChange={state.setResolutionNote}
            onResolve={(decision) => void state.resolveSelected(decision)}
            onSuspendAccount={() => void state.suspendSelectedAccount()}
            onRevokeHandle={() => void state.revokeSelectedHandle()}
          />
        </div>
      ) : (
        <AdminNonReadyState
          locale={p.locale}
          viewState={state.viewState}
          statusFilter={state.statusFilter}
          onRefresh={state.refresh}
        />
      )}
    </>
  );
}
