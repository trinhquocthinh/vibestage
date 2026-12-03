import {
  EN_ADMIN_OPS_MESSAGES,
  EN_MODERATION_MESSAGES,
  type AdminOpsMessageKey,
  type InterfaceLocale,
} from '@vibestage/contracts/i18n';
import { useState } from 'react';
import { createWebTranslator } from '@web/shared/i18n/webI18n.js';
import {
  createQuotaPolicyDraft,
  validateQuotaPolicyDraft,
  type AsyncPanelState,
  type QuotaNumericField,
  type QuotaPlan,
  type QuotaPolicyDraft,
} from '../../../application/orchestrateAdminOps.js';
import type { QuotaPolicyView } from '../../../application/ports/adminOpsPort.js';
import type { QuotaPlanFeedback } from '../../../application/useAdminOpsPanel.js';
import './AdminOpsPanels.css';

const PLAN_LABELS: Readonly<Record<QuotaPlan, AdminOpsMessageKey>> = {
  guest: 'planGuest',
  free: 'planFree',
  pro: 'planPro',
};

const FIELD_META: ReadonlyArray<readonly [QuotaNumericField, AdminOpsMessageKey]> = [
  ['maxDailySocialExports', 'fieldDailyExports'],
  ['maxActiveStageBlocks', 'fieldActiveBlocks'],
  ['maxCarouselSlides', 'fieldCarouselSlides'],
  ['maxUploadBytes', 'fieldUploadBytes'],
  ['maxDailyExportsPerNetwork', 'fieldNetworkExports'],
];

const SKELETON_CARDS = [0, 1, 2] as const;
const formatUtc = (iso: string) => `${iso.slice(0, 16).replace('T', ' ')} UTC`;

function QuotaFieldsList(p: {
  readonly plan: QuotaPlan;
  readonly locale: InterfaceLocale;
  readonly draft: QuotaPolicyDraft;
  readonly invalidFields: ReadonlySet<QuotaNumericField>;
  readonly saving: boolean;
  readonly onChange: (field: keyof QuotaPolicyDraft, value: string) => void;
}) {
  const t = createWebTranslator(EN_ADMIN_OPS_MESSAGES, p.locale);
  return (
    <div className="vs-ops-fields">
      {FIELD_META.map(([field, labelKey]) => {
        const inputId = `quota-${p.plan}-${field}`;
        const isInvalid = p.invalidFields.has(field);
        return (
          <div key={field} className="vs-ops-field">
            <label htmlFor={inputId}>{t(labelKey)}</label>
            <input
              id={inputId}
              type="text"
              inputMode="numeric"
              className={`vs-ops-input${isInvalid ? ' vs-ops-input--invalid' : ''}`}
              value={p.draft[field]}
              disabled={p.saving}
              aria-invalid={isInvalid}
              data-testid={`quota-input-${p.plan}-${field}`}
              onChange={(e) => p.onChange(field, e.target.value)}
            />
          </div>
        );
      })}
      <div className="vs-ops-field">
        <label htmlFor={`quota-${p.plan}-note`}>{t('fieldNoteLabel')}</label>
        <input
          id={`quota-${p.plan}-note`}
          type="text"
          maxLength={500}
          className="vs-ops-input vs-ops-input--text"
          placeholder={t('fieldNotePlaceholder')}
          value={p.draft.note}
          disabled={p.saving}
          data-testid={`quota-input-${p.plan}-note`}
          onChange={(e) => p.onChange('note', e.target.value)}
        />
      </div>
    </div>
  );
}

function QuotaPolicyCard(p: {
  readonly policy: QuotaPolicyView;
  readonly locale: InterfaceLocale;
  readonly saving: boolean;
  readonly feedback: { readonly kind: 'success' | 'error'; readonly message: string } | undefined;
  readonly onSave: (plan: QuotaPlan, draft: QuotaPolicyDraft, original: QuotaPolicyView) => void;
}) {
  const t = createWebTranslator(EN_ADMIN_OPS_MESSAGES, p.locale);
  const [draft, setDraft] = useState<QuotaPolicyDraft>(() => createQuotaPolicyDraft(p.policy));
  const check = validateQuotaPolicyDraft(draft, p.policy);
  const canSubmit = check.valid && check.hasChanges && !p.saving;

  return (
    <article className="vs-ops-card" data-testid={`quota-card-${p.policy.plan}`}>
      <div className="vs-ops-card__hd">
        <h2 className="vs-ops-card__title">{t(PLAN_LABELS[p.policy.plan])}</h2>
        <span className="vs-mod-mono vs-mod-muted">
          {t('quotaUpdatedAtLabel')}: {formatUtc(p.policy.updatedAt)}
        </span>
      </div>
      <QuotaFieldsList
        plan={p.policy.plan}
        locale={p.locale}
        draft={draft}
        invalidFields={new Set(check.invalidFields)}
        saving={p.saving}
        onChange={(field, value) => setDraft((prev) => ({ ...prev, [field]: value }))}
      />
      {p.feedback ? (
        <div
          className={`vs-mod-feedback vs-mod-feedback--${p.feedback.kind}`}
          role={p.feedback.kind === 'error' ? 'alert' : 'status'}
          data-testid={`quota-feedback-${p.policy.plan}`}
        >
          {p.feedback.message}
        </div>
      ) : null}
      <button
        type="button"
        className="vs-mod-btn vs-mod-btn--accent"
        disabled={!canSubmit}
        data-testid={`quota-save-${p.policy.plan}`}
        onClick={() => p.onSave(p.policy.plan, draft, p.policy)}
      >
        {p.saving ? t('savingPolicyButton') : t('savePolicyButton')}
      </button>
    </article>
  );
}

function QuotaPoliciesBody(p: {
  readonly locale: InterfaceLocale;
  readonly state: AsyncPanelState<readonly QuotaPolicyView[]>;
  readonly savingPlan: QuotaPlan | null;
  readonly feedbackByPlan: QuotaPlanFeedback;
  readonly onRefresh: () => void;
  readonly onSave: (plan: QuotaPlan, draft: QuotaPolicyDraft, original: QuotaPolicyView) => void;
}) {
  const t = createWebTranslator(EN_ADMIN_OPS_MESSAGES, p.locale);
  const tMod = createWebTranslator(EN_MODERATION_MESSAGES, p.locale);
  if (p.state.status === 'loading' || p.state.status === 'idle') {
    return (
      <div
        className="vs-mod-skeleton"
        aria-busy="true"
        aria-label={t('quotaLoadingAria')}
        data-testid="quota-policies-loading"
      >
        {SKELETON_CARDS.map((i) => (
          <div key={i} className="vs-mod-skeleton__row" />
        ))}
      </div>
    );
  }
  if (p.state.status === 'error') {
    return (
      <section className="vs-mod-state-card" role="alert" data-testid="quota-policies-error">
        <h2 className="vs-mod-state-title">{t('quotaLoadErrorTitle')}</h2>
        <p className="vs-mod-muted">{p.state.message}</p>
        <button type="button" className="vs-mod-btn vs-mod-btn--accent" onClick={p.onRefresh}>
          {tMod('retryButton')}
        </button>
      </section>
    );
  }
  return (
    <div className="vs-ops-quota-grid">
      {p.state.data.map((policy) => (
        <QuotaPolicyCard
          key={`${policy.plan}:${policy.updatedAt}`}
          policy={policy}
          locale={p.locale}
          saving={p.savingPlan === policy.plan}
          feedback={p.feedbackByPlan[policy.plan]}
          onSave={p.onSave}
        />
      ))}
    </div>
  );
}

// Tab Quota Policies trên S9: chỉnh 5 ngưỡng gói guest/free/pro trực tiếp trên D1 có hiệu lực ngay (TC-068).
export function AdminQuotaPoliciesPanel(p: {
  readonly locale: InterfaceLocale;
  readonly state: AsyncPanelState<readonly QuotaPolicyView[]>;
  readonly savingPlan: QuotaPlan | null;
  readonly feedbackByPlan: QuotaPlanFeedback;
  readonly onRefresh: () => void;
  readonly onSave: (plan: QuotaPlan, draft: QuotaPolicyDraft, original: QuotaPolicyView) => void;
}) {
  const t = createWebTranslator(EN_ADMIN_OPS_MESSAGES, p.locale);
  const tMod = createWebTranslator(EN_MODERATION_MESSAGES, p.locale);
  const loading = p.state.status === 'loading' || p.state.status === 'idle';

  return (
    <section className="vs-ops-section" data-testid="admin-quota-policies-panel">
      <div className="vs-mod-header">
        <div>
          <h1 className="vs-mod-title">{t('quotaTitle')}</h1>
          <p className="vs-mod-muted">{t('quotaSubtitle')}</p>
        </div>
        <button
          type="button"
          className="vs-mod-btn"
          disabled={loading}
          data-testid="quota-refresh-btn"
          onClick={p.onRefresh}
        >
          {loading ? tMod('refreshingButton') : tMod('refreshButton')}
        </button>
      </div>
      <p className="vs-ops-notice">{t('quotaEffectiveNotice')}</p>
      <QuotaPoliciesBody {...p} />
    </section>
  );
}
