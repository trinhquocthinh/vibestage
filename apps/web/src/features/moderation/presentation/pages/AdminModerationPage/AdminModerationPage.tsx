import {
  EN_ADMIN_OPS_MESSAGES,
  EN_MODERATION_MESSAGES,
  type AdminOpsMessageKey,
  type InterfaceLocale,
} from '@vibestage/contracts/i18n';
import { useState } from 'react';
import { createWebTranslator, resolveActiveWebLocale } from '@web/shared/i18n/webI18n.js';
import { handleSpaLinkClick } from '@web/shared/routing/appRoute.js';
import type { AdminModerationViewState } from '../../../application/orchestrateAdminModeration.js';
import type { AdminSectionTab } from '../../../application/orchestrateAdminOps.js';
import type { AdminOpsApiPort } from '../../../application/ports/adminOpsPort.js';
import type { ModerationApiPort } from '../../../application/ports/moderationPort.js';
import { useAdminModeration } from '../../../application/useAdminModeration.js';
import { useAdminOpsPanel } from '../../../application/useAdminOpsPanel.js';
import { createHttpAdminOpsAdapter } from '../../../infrastructure/httpAdminOpsAdapter.js';
import { createHttpModerationAdapter } from '../../../infrastructure/httpModerationAdapter.js';
import { AdminAuditLogPanel } from './AdminAuditLogPanel.js';
import './AdminModerationPage.css';
import { AdminQueueSection } from './AdminQueueSection.js';
import { AdminQuotaPoliciesPanel } from './AdminQuotaPoliciesPanel.js';
import { AdminWeeklyFunnelPanel } from './AdminWeeklyFunnelPanel.js';

const DEFAULT_PORT = createHttpModerationAdapter();
const DEFAULT_OPS_PORT = createHttpAdminOpsAdapter();

const SECTION_TABS: ReadonlyArray<readonly [AdminSectionTab, AdminOpsMessageKey]> = [
  ['queue', 'tabAbuseQueue'],
  ['quotas', 'tabQuotaPolicies'],
  ['funnel', 'tabWeeklyFunnel'],
  ['audit', 'tabAuditLog'],
];

interface AdminModerationPageProps {
  readonly search?: string;
  readonly port?: ModerationApiPort;
  readonly opsPort?: AdminOpsApiPort;
  readonly initialState?: AdminModerationViewState;
  readonly nowMs?: number;
}

function AdminTopbar(p: {
  readonly locale: InterfaceLocale;
  readonly activeTab: AdminSectionTab;
  readonly onSelectTab: (next: AdminSectionTab) => void;
}) {
  const t = createWebTranslator(EN_MODERATION_MESSAGES, p.locale);
  const tOps = createWebTranslator(EN_ADMIN_OPS_MESSAGES, p.locale);
  return (
    <header className="vs-mod-topbar">
      <div className="vs-mod-topbar__in">
        <div className="vs-mod-brand">
          <span className="vs-mod-brand__mark" aria-hidden="true" />
          <span className="vs-mod-brand__name">VibeStage</span>
          <span className="vs-mod-pill">{t('pageEyebrow')}</span>
        </div>
        <nav className="vs-mod-nav" aria-label={tOps('navAriaLabel')}>
          {SECTION_TABS.map(([tab, key]) => (
            <button
              key={tab}
              type="button"
              aria-current={p.activeTab === tab ? 'page' : undefined}
              className={`vs-mod-nav-tab${p.activeTab === tab ? ' vs-mod-nav-tab--on' : ''}`}
              data-testid={`admin-nav-tab-${tab}`}
              onClick={() => p.onSelectTab(tab)}
            >
              {tOps(key)}
            </button>
          ))}
        </nav>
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

// Màn hình S9 Bảng Quản trị (/admin/moderation): 4 tab Abuse Queue, Quota Policies, Weekly Funnel, Audit Log (E5-S1-T3b).
export function AdminModerationPage({
  search = '',
  port = DEFAULT_PORT,
  opsPort = DEFAULT_OPS_PORT,
  initialState,
  nowMs,
}: AdminModerationPageProps) {
  const locale = resolveActiveWebLocale(search);
  const [opsForbiddenCode, setOpsForbiddenCode] = useState<string | null>(null);
  const ops = useAdminOpsPanel(opsPort, locale, setOpsForbiddenCode);
  const state = useAdminModeration(port, opsPort, locale, initialState, nowMs, ops.invalidateAudit);

  const deniedCode =
    opsForbiddenCode ?? (state.viewState.status === 'forbidden' ? state.viewState.code : null);
  if (deniedCode) {
    return <AdminForbiddenView code={deniedCode} locale={locale} />;
  }

  return (
    <div className="vs-mod-page" data-theme="dark" data-testid="admin-moderation-page">
      <AdminTopbar locale={locale} activeTab={ops.activeTab} onSelectTab={ops.selectTab} />
      <main className="vs-mod-main">
        {ops.activeTab === 'queue' ? (
          <AdminQueueSection locale={locale} state={state} />
        ) : ops.activeTab === 'quotas' ? (
          <AdminQuotaPoliciesPanel
            locale={locale}
            state={ops.quotasState}
            savingPlan={ops.savingPlan}
            feedbackByPlan={ops.feedbackByPlan}
            onRefresh={ops.refreshQuotas}
            onSave={(plan, draft, original) => void ops.savePolicy(plan, draft, original)}
          />
        ) : ops.activeTab === 'funnel' ? (
          <AdminWeeklyFunnelPanel locale={locale} state={ops.funnelState} onRefresh={ops.refreshFunnel} />
        ) : (
          <AdminAuditLogPanel locale={locale} state={ops.auditState} onRefresh={ops.refreshAudit} />
        )}
      </main>
    </div>
  );
}
