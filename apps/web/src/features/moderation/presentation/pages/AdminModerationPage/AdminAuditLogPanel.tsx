import {
  EN_ADMIN_OPS_MESSAGES,
  EN_MODERATION_MESSAGES,
  type InterfaceLocale,
} from '@vibestage/contracts/i18n';
import { createWebTranslator } from '@web/shared/i18n/webI18n.js';
import type { AsyncPanelState } from '../../../application/orchestrateAdminOps.js';
import type { AdminAuditLogView } from '../../../application/ports/adminOpsPort.js';
import './AdminOpsPanels.css';

const SKELETON_ROWS = [0, 1, 2, 3, 4] as const;
const formatUtc = (iso: string) => `${iso.slice(0, 19).replace('T', ' ')} UTC`;

function AuditLogTable(p: {
  readonly items: readonly AdminAuditLogView[];
  readonly locale: InterfaceLocale;
}) {
  const t = createWebTranslator(EN_ADMIN_OPS_MESSAGES, p.locale);
  return (
    <div className="vs-mod-table-wrap">
      <table className="vs-mod-table vs-ops-table" data-testid="audit-log-table">
        <thead>
          <tr>
            <th>{t('colTimestamp')}</th>
            <th>{t('colAdmin')}</th>
            <th>{t('colAction')}</th>
            <th>{t('colTargetRef')}</th>
            <th>{t('colNote')}</th>
          </tr>
        </thead>
        <tbody>
          {p.items.map((entry) => (
            <tr key={entry.id} className="vs-mod-row">
              <td className="vs-ops-num">{formatUtc(entry.createdAt)}</td>
              <td className="vs-ops-num">{entry.adminEmail}</td>
              <td>
                <span className="vs-mod-reason-tag">{entry.action}</span>
              </td>
              <td className="vs-ops-num">
                {entry.targetType}:{entry.targetId}
              </td>
              <td className="vs-ops-wrap-cell vs-mod-muted">{entry.note ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Tab Audit Log trên S9: hiển thị nhật ký thao tác quản trị theo thứ tự mới nhất trước (SPEC-019).
export function AdminAuditLogPanel(p: {
  readonly locale: InterfaceLocale;
  readonly state: AsyncPanelState<readonly AdminAuditLogView[]>;
  readonly onRefresh: () => void;
}) {
  const t = createWebTranslator(EN_ADMIN_OPS_MESSAGES, p.locale);
  const tMod = createWebTranslator(EN_MODERATION_MESSAGES, p.locale);
  const loading = p.state.status === 'loading' || p.state.status === 'idle';

  return (
    <section className="vs-ops-section" data-testid="admin-audit-log-panel">
      <div className="vs-mod-header">
        <div>
          <h1 className="vs-mod-title">{t('auditTitle')}</h1>
          <p className="vs-mod-muted">{t('auditSubtitle')}</p>
        </div>
        <button
          type="button"
          className="vs-mod-btn"
          disabled={loading}
          data-testid="audit-log-refresh-btn"
          onClick={p.onRefresh}
        >
          {loading ? tMod('refreshingButton') : tMod('refreshButton')}
        </button>
      </div>
      {loading ? (
        <div
          className="vs-mod-skeleton"
          aria-busy="true"
          aria-label={t('auditLoadingAria')}
          data-testid="audit-log-loading"
        >
          {SKELETON_ROWS.map((i) => (
            <div key={i} className="vs-mod-skeleton__row" />
          ))}
        </div>
      ) : p.state.status === 'error' ? (
        <section className="vs-mod-state-card" role="alert" data-testid="audit-log-error">
          <h2 className="vs-mod-state-title">{t('auditLoadErrorTitle')}</h2>
          <p className="vs-mod-muted">{p.state.message}</p>
          <button type="button" className="vs-mod-btn vs-mod-btn--accent" onClick={p.onRefresh}>
            {tMod('retryButton')}
          </button>
        </section>
      ) : p.state.data.length === 0 ? (
        <section className="vs-mod-empty" data-testid="audit-log-empty">
          <h2 className="vs-mod-state-title">{t('auditEmptyTitle')}</h2>
          <p className="vs-mod-muted">{t('auditEmptyDescription')}</p>
        </section>
      ) : (
        <AuditLogTable items={p.state.data} locale={p.locale} />
      )}
    </section>
  );
}
