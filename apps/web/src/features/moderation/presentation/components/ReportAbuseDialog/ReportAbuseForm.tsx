import { EN_MODERATION_MESSAGES, type InterfaceLocale } from '@vibestage/contracts/i18n';
import { createWebTranslator } from '@web/shared/i18n/webI18n.js';
import type { FormEvent } from 'react';
import type { ModerationReason } from '../../../application/ports/moderationPort.js';
import { MAX_ABUSE_DETAILS_LENGTH } from '../../../application/submitPublicAbuseReport.js';

const REASON_OPTIONS = [
  ['phishing', 'reasonPhishing'],
  ['copyright', 'reasonCopyright'],
  ['illegal_content', 'reasonIllegalContent'],
  ['impersonation', 'reasonImpersonation'],
] as const;

interface ReportAbuseFormProps {
  readonly locale: InterfaceLocale;
  readonly reason: ModerationReason;
  readonly details: string;
  readonly submitting: boolean;
  readonly errorMessage: string | null;
  readonly onReasonChange: (next: ModerationReason) => void;
  readonly onDetailsChange: (next: string) => void;
  readonly onSubmit: (e: FormEvent) => void;
  readonly onClose: () => void;
}

function ReportReasonFieldset(p: {
  readonly locale: InterfaceLocale;
  readonly reason: ModerationReason;
  readonly disabled: boolean;
  readonly onChange: (next: ModerationReason) => void;
}) {
  const t = createWebTranslator(EN_MODERATION_MESSAGES, p.locale);
  return (
    <fieldset className="vs-rep-reasons">
      <legend className="vs-rep-legend">{t('reasonLegend')}</legend>
      {REASON_OPTIONS.map(([value, key]) => (
        <label key={value} className={`vs-rep-opt${p.reason === value ? ' vs-rep-opt--on' : ''}`}>
          <input
            type="radio"
            name="abuse-reason"
            value={value}
            checked={p.reason === value}
            data-testid={`report-reason-${value}`}
            disabled={p.disabled}
            onChange={() => p.onChange(value)}
          />
          <span>{t(key)}</span>
        </label>
      ))}
    </fieldset>
  );
}

function ReportDetailsField(p: {
  readonly locale: InterfaceLocale;
  readonly details: string;
  readonly disabled: boolean;
  readonly onChange: (next: string) => void;
}) {
  const t = createWebTranslator(EN_MODERATION_MESSAGES, p.locale);
  return (
    <div className="vs-rep-field">
      <div className="vs-rep-field__hd">
        <label className="vs-rep-label" htmlFor="vs-report-details">
          {t('detailsLabel')}
        </label>
        <span className="vs-rep-count" data-testid="report-details-counter">
          {t('detailsCounter', { count: p.details.length, max: MAX_ABUSE_DETAILS_LENGTH })}
        </span>
      </div>
      <textarea
        id="vs-report-details"
        className="vs-rep-textarea"
        rows={3}
        maxLength={MAX_ABUSE_DETAILS_LENGTH}
        placeholder={t('detailsPlaceholder')}
        value={p.details}
        disabled={p.disabled}
        data-testid="report-details-input"
        onChange={(e) => p.onChange(e.target.value)}
      />
    </div>
  );
}

// Form chọn 4 lý do vi phạm & mô tả tùy chọn <= 500 ký tự trong ReportAbuseDialog (SPEC-013, BR-046).
export function ReportAbuseForm(p: ReportAbuseFormProps) {
  const t = createWebTranslator(EN_MODERATION_MESSAGES, p.locale);
  return (
    <form className="vs-rep-form" onSubmit={p.onSubmit} noValidate>
      <ReportReasonFieldset
        locale={p.locale}
        reason={p.reason}
        disabled={p.submitting}
        onChange={p.onReasonChange}
      />
      <ReportDetailsField
        locale={p.locale}
        details={p.details}
        disabled={p.submitting}
        onChange={p.onDetailsChange}
      />
      {p.errorMessage ? (
        <div className="vs-rep-alert" role="alert" data-testid="report-error-alert">
          {p.errorMessage}
        </div>
      ) : null}
      <div className="vs-rep-actions">
        <button type="button" className="vs-rep-btn" onClick={p.onClose} disabled={p.submitting}>
          {t('cancelButton')}
        </button>
        <button
          type="submit"
          className="vs-rep-btn vs-rep-btn--pri"
          disabled={p.submitting}
          data-testid="report-submit-btn"
        >
          {p.submitting ? t('submittingButton') : t('submitButton')}
        </button>
      </div>
    </form>
  );
}
