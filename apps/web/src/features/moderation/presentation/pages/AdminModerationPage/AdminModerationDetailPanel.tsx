import { EN_MODERATION_MESSAGES, type InterfaceLocale } from '@vibestage/contracts/i18n';
import { createWebTranslator } from '@web/shared/i18n/webI18n.js';
import { MAX_RESOLUTION_NOTE_LENGTH } from '../../../application/orchestrateAdminModeration.js';
import { canRevokeReportHandle, canSuspendReportAccount } from '../../../application/orchestrateAdminOps.js';
import type { AdminAbuseReportView, ModerationDecision } from '../../../application/ports/moderationPort.js';
import type { AdminDetailAction } from '../../../application/useAdminModeration.js';
import './AdminModerationDetailPanel.css';
import { AdminOwnerActions } from './AdminOwnerActions.js';

interface AdminModerationDetailPanelProps {
  readonly report: AdminAbuseReportView | null;
  readonly locale: InterfaceLocale;
  readonly resolutionNote: string;
  readonly submittingAction: AdminDetailAction | null;
  readonly feedback: { readonly kind: 'success' | 'error'; readonly message: string } | null;
  readonly onNoteChange: (next: string) => void;
  readonly onResolve: (decision: ModerationDecision) => void;
  readonly onSuspendAccount: () => void;
  readonly onRevokeHandle: () => void;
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

function NoteInputField(p: {
  readonly locale: InterfaceLocale;
  readonly resolutionNote: string;
  readonly busy: boolean;
  readonly onNoteChange: (next: string) => void;
}) {
  const t = createWebTranslator(EN_MODERATION_MESSAGES, p.locale);
  return (
    <>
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
        disabled={p.busy}
        data-testid="admin-resolution-note-input"
        onChange={(e) => p.onNoteChange(e.target.value)}
      />
    </>
  );
}

function ResolutionActionForm(
  p: Omit<AdminModerationDetailPanelProps, 'report'> & { readonly report: AdminAbuseReportView },
) {
  const t = createWebTranslator(EN_MODERATION_MESSAGES, p.locale);
  const busy = p.submittingAction !== null;
  const isOpen = p.report.status === 'open';
  const showNoteBox = isOpen || canSuspendReportAccount(p.report) || canRevokeReportHandle(p.report);

  return (
    <div className="vs-mod-form">
      {showNoteBox ? (
        <NoteInputField
          locale={p.locale}
          resolutionNote={p.resolutionNote}
          busy={busy}
          onNoteChange={p.onNoteChange}
        />
      ) : null}
      {p.feedback ? (
        <div
          className={`vs-mod-feedback vs-mod-feedback--${p.feedback.kind}`}
          role={p.feedback.kind === 'error' ? 'alert' : 'status'}
          data-testid="admin-action-feedback"
        >
          {p.feedback.message}
        </div>
      ) : null}
      {isOpen ? (
        <div className="vs-mod-actions">
          <button
            type="button"
            className="vs-mod-btn vs-mod-btn--danger"
            disabled={busy}
            data-testid="admin-suspend-btn"
            onClick={() => p.onResolve('suspend')}
          >
            {p.submittingAction === 'suspend' ? t('suspendingButton') : t('suspendButton')}
          </button>
          <button
            type="button"
            className="vs-mod-btn"
            disabled={busy}
            data-testid="admin-dismiss-btn"
            onClick={() => p.onResolve('dismiss')}
          >
            {p.submittingAction === 'dismiss' ? t('dismissingButton') : t('dismissButton')}
          </button>
        </div>
      ) : null}
      <AdminOwnerActions
        report={p.report}
        locale={p.locale}
        busy={busy}
        submittingAction={p.submittingAction}
        onSuspendAccount={p.onSuspendAccount}
        onRevokeHandle={p.onRevokeHandle}
      />
    </div>
  );
}

// Panel chi tiết báo cáo & thao tác Suspend/Dismiss, Suspend Account và Revoke Handle bên phải Split Workbench S9.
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
      {p.report.status !== 'open' ? <ResolvedSummary report={p.report} locale={p.locale} /> : null}
      <ResolutionActionForm
        report={p.report}
        locale={p.locale}
        resolutionNote={p.resolutionNote}
        submittingAction={p.submittingAction}
        feedback={p.feedback}
        onNoteChange={p.onNoteChange}
        onResolve={p.onResolve}
        onSuspendAccount={p.onSuspendAccount}
        onRevokeHandle={p.onRevokeHandle}
      />
    </section>
  );
}
