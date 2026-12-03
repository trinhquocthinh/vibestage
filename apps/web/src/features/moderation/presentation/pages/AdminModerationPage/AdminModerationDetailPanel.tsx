import { EN_MODERATION_MESSAGES, type InterfaceLocale } from '@vibestage/contracts/i18n';
import { createWebTranslator } from '@web/shared/i18n/webI18n.js';
import { MAX_RESOLUTION_NOTE_LENGTH } from '../../../application/orchestrateAdminModeration.js';
import type { AdminAbuseReportView, ModerationDecision } from '../../../application/ports/moderationPort.js';
import './AdminModerationDetailPanel.css';

interface AdminModerationDetailPanelProps {
  readonly report: AdminAbuseReportView | null;
  readonly locale: InterfaceLocale;
  readonly resolutionNote: string;
  readonly submittingDecision: ModerationDecision | null;
  readonly feedback: { readonly kind: 'success' | 'error'; readonly message: string } | null;
  readonly onNoteChange: (next: string) => void;
  readonly onResolve: (decision: ModerationDecision) => void;
}

const formatUtcTimestamp = (iso: string | null) => (iso ? `${iso.slice(0, 16).replace('T', ' ')} UTC` : '—');

const formatTargetHeading = (r: AdminAbuseReportView) =>
  r.targetType === 'stage_profile' && r.targetLabel ? `@${r.targetLabel}` : (r.targetLabel ?? r.targetId);

function ResolvedSummary(p: { readonly report: AdminAbuseReportView; readonly locale: InterfaceLocale }) {
  const t = createWebTranslator(EN_MODERATION_MESSAGES, p.locale);
  return (
    <dl className="vs-mod-resolved" data-testid="admin-resolved-summary">
      <div>
        <dt>{t('resolvedByLabel')}</dt>
        <dd className="vs-mod-mono">{p.report.resolvedByAdminEmail ?? '—'}</dd>
      </div>
      <div>
        <dt>{t('resolvedAtLabel')}</dt>
        <dd className="vs-mod-mono">{formatUtcTimestamp(p.report.resolvedAt)}</dd>
      </div>
      <div className="vs-mod-resolved__full">
        <dt>{t('resolvedNoteLabel')}</dt>
        <dd>{p.report.resolutionNote ?? '—'}</dd>
      </div>
    </dl>
  );
}

function ReportMetadataGrid(p: { readonly report: AdminAbuseReportView; readonly locale: InterfaceLocale }) {
  const t = createWebTranslator(EN_MODERATION_MESSAGES, p.locale);
  return (
    <>
      <dl className="vs-mod-meta">
        <div>
          <dt>{t('colTarget')}</dt>
          <dd className="vs-mod-mono">
            {p.report.targetType === 'stage_profile' ? t('targetTypeStage') : t('targetTypeScene')}
          </dd>
        </div>
        <div>
          <dt>{t('targetStatusLabel')}</dt>
          <dd className="vs-mod-mono">{p.report.targetStatus ?? '—'}</dd>
        </div>
        <div>
          <dt>{t('colReason')}</dt>
          <dd className="vs-mod-mono">{p.report.reason}</dd>
        </div>
        <div>
          <dt>{t('colSla')}</dt>
          <dd className="vs-mod-mono">{formatUtcTimestamp(p.report.slaDeadlineAt)}</dd>
        </div>
      </dl>
      <div className="vs-mod-details-box">
        <span className="vs-mod-lbl">{t('detailsHeading')}</span>
        <p className="vs-mod-details-text">{p.report.details ?? t('noDetailsText')}</p>
      </div>
    </>
  );
}

function ResolutionActionForm(p: Omit<AdminModerationDetailPanelProps, 'report'>) {
  const t = createWebTranslator(EN_MODERATION_MESSAGES, p.locale);
  const busy = p.submittingDecision !== null;
  return (
    <div className="vs-mod-form">
      <div className="vs-mod-field-hd">
        <label className="vs-mod-lbl" htmlFor="admin-resolution-note">
          {t('resolutionNoteLabel')}
        </label>
        <span className="vs-mod-mono vs-mod-muted">
          {t('detailsCounter', { count: p.resolutionNote.length, max: MAX_RESOLUTION_NOTE_LENGTH })}
        </span>
      </div>
      <textarea
        id="admin-resolution-note"
        className="vs-mod-textarea"
        rows={3}
        maxLength={MAX_RESOLUTION_NOTE_LENGTH}
        placeholder={t('resolutionNotePlaceholder')}
        value={p.resolutionNote}
        disabled={busy}
        data-testid="admin-resolution-note-input"
        onChange={(e) => p.onNoteChange(e.target.value)}
      />
      {p.feedback ? (
        <div
          className={`vs-mod-feedback vs-mod-feedback--${p.feedback.kind}`}
          role={p.feedback.kind === 'error' ? 'alert' : 'status'}
          data-testid="admin-action-feedback"
        >
          {p.feedback.message}
        </div>
      ) : null}
      <div className="vs-mod-actions">
        <button
          type="button"
          className="vs-mod-btn vs-mod-btn--danger"
          disabled={busy}
          data-testid="admin-suspend-btn"
          onClick={() => p.onResolve('suspend')}
        >
          {p.submittingDecision === 'suspend' ? t('suspendingButton') : t('suspendButton')}
        </button>
        <button
          type="button"
          className="vs-mod-btn"
          disabled={busy}
          data-testid="admin-dismiss-btn"
          onClick={() => p.onResolve('dismiss')}
        >
          {p.submittingDecision === 'dismiss' ? t('dismissingButton') : t('dismissButton')}
        </button>
      </div>
    </div>
  );
}

// Panel chi tiết báo cáo & form quyết định Suspend/Dismiss bên phải bố cục Split Workbench S9.
export function AdminModerationDetailPanel(p: AdminModerationDetailPanelProps) {
  const t = createWebTranslator(EN_MODERATION_MESSAGES, p.locale);
  if (!p.report) {
    return (
      <section className="vs-mod-inspector vs-mod-inspector--idle" aria-label={t('detailAriaLabel')}>
        <p className="vs-mod-muted">{t('selectPrompt')}</p>
      </section>
    );
  }
  const stageHref =
    p.report.targetType === 'stage_profile' && p.report.targetLabel
      ? `/stages/${encodeURIComponent(p.report.targetLabel)}`
      : null;

  return (
    <section
      className="vs-mod-inspector"
      aria-label={t('detailAriaLabel')}
      data-testid="admin-moderation-inspector"
    >
      <div className="vs-mod-ins-hd">
        <span className="vs-mod-mono vs-mod-muted">#{p.report.id}</span>
        <h2 className="vs-mod-ins-title">{formatTargetHeading(p.report)}</h2>
        {stageHref ? (
          <a
            className="vs-mod-stage-link"
            href={stageHref}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="admin-open-public-stage-link"
          >
            {t('openPublicStageLink')} →
          </a>
        ) : null}
      </div>
      <ReportMetadataGrid report={p.report} locale={p.locale} />
      {p.report.status === 'open' ? (
        <ResolutionActionForm
          locale={p.locale}
          resolutionNote={p.resolutionNote}
          submittingDecision={p.submittingDecision}
          feedback={p.feedback}
          onNoteChange={p.onNoteChange}
          onResolve={p.onResolve}
        />
      ) : (
        <ResolvedSummary report={p.report} locale={p.locale} />
      )}
    </section>
  );
}
