import { EN_MODERATION_MESSAGES, type InterfaceLocale } from '@vibestage/contracts/i18n';
import { createWebTranslator } from '@web/shared/i18n/webI18n.js';
import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import type { ModerationApiPort, ModerationReason } from '../../../application/ports/moderationPort.js';
import { submitPublicAbuseReport } from '../../../application/submitPublicAbuseReport.js';
import { createHttpModerationAdapter } from '../../../infrastructure/httpModerationAdapter.js';
import './ReportAbuseDialog.css';
import { ReportAbuseForm } from './ReportAbuseForm.js';

const DEFAULT_MODERATION_PORT = createHttpModerationAdapter();

interface ReportAbuseDialogProps {
  readonly isOpen: boolean;
  readonly targetHandle: string;
  readonly locale: InterfaceLocale;
  readonly onClose: () => void;
  readonly port?: ModerationApiPort;
}

function ReportSuccessPanel(p: { readonly locale: InterfaceLocale; readonly onClose: () => void }) {
  const t = createWebTranslator(EN_MODERATION_MESSAGES, p.locale);
  return (
    <div className="vs-rep-done" data-testid="report-success-view">
      <div className="vs-rep-done__badge" aria-hidden="true">
        ✓
      </div>
      <h3 className="vs-rep-done__title">{t('successTitle')}</h3>
      <p className="vs-rep-done__desc">{t('successDescription')}</p>
      <button
        type="button"
        className="vs-rep-btn vs-rep-btn--pri"
        data-testid="report-done-btn"
        onClick={p.onClose}
      >
        {t('doneButton')}
      </button>
    </div>
  );
}

function ReportDialogHeader(p: {
  readonly targetHandle: string;
  readonly locale: InterfaceLocale;
  readonly disabled: boolean;
  readonly onClose: () => void;
}) {
  const t = createWebTranslator(EN_MODERATION_MESSAGES, p.locale);
  return (
    <header className="vs-rep-hd">
      <div>
        <h2 id="vs-report-dialog-title" className="vs-rep-title">
          {t('dialogTitle')}
        </h2>
        <p id="vs-report-dialog-desc" className="vs-rep-sub">
          @{p.targetHandle} · {t('dialogSubtitle')}
        </p>
      </div>
      <button
        type="button"
        className="vs-rep-close"
        aria-label={t('closeAriaLabel')}
        data-testid="report-close-btn"
        data-autofocus="true"
        disabled={p.disabled}
        onClick={p.onClose}
      >
        ×
      </button>
    </header>
  );
}

function useModalDialogLifecycle(dialogRef: { readonly current: HTMLDialogElement | null }) {
  useEffect(() => {
    const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    if (dialog && typeof dialog.showModal === 'function' && !dialog.open) dialog.showModal();
    dialog?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    return () => {
      if (dialog && dialog.open && typeof dialog.close === 'function') dialog.close();
      if (prevFocus?.isConnected) prevFocus.focus();
      else document.querySelector<HTMLElement>('[data-testid="public-stage-report-btn"]')?.focus();
    };
  }, [dialogRef]);
}

function useReportFormState(targetHandle: string, locale: InterfaceLocale, port: ModerationApiPort) {
  const [reason, setReason] = useState<ModerationReason>('phishing');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setErrorMessage(null);
    const outcome = await submitPublicAbuseReport({ targetHandle, reason, details }, port, locale);
    setSubmitting(false);
    if (outcome.ok) setSubmitted(true);
    else setErrorMessage(outcome.message);
  };

  return { reason, details, submitting, submitted, errorMessage, setReason, setDetails, handleSubmit };
}

function ReportDialogContent({
  targetHandle,
  locale,
  onClose,
  port = DEFAULT_MODERATION_PORT,
}: Omit<ReportAbuseDialogProps, 'isOpen'>) {
  const form = useReportFormState(targetHandle, locale, port);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const backdropDownRef = useRef(false);
  useModalDialogLifecycle(dialogRef);

  const requestClose = () => {
    if (!form.submitting) onClose();
  };

  const handleBackdropClick = (e: MouseEvent<HTMLDialogElement>) => {
    const startedOnBackdrop = backdropDownRef.current;
    backdropDownRef.current = false;
    if (startedOnBackdrop && e.target === e.currentTarget) requestClose();
  };

  return (
    <dialog
      ref={dialogRef}
      className="vs-rep-dialog"
      aria-labelledby="vs-report-dialog-title"
      aria-describedby="vs-report-dialog-desc"
      data-testid="report-abuse-dialog"
      onCancel={(e) => {
        e.preventDefault();
        requestClose();
      }}
      onPointerDown={(e) => {
        backdropDownRef.current = e.target === e.currentTarget;
      }}
      onClick={handleBackdropClick}
    >
      <div className="vs-rep-panel">
        <ReportDialogHeader
          targetHandle={targetHandle}
          locale={locale}
          disabled={form.submitting}
          onClose={requestClose}
        />
        {form.submitted ? (
          <ReportSuccessPanel locale={locale} onClose={onClose} />
        ) : (
          <ReportAbuseForm
            locale={locale}
            reason={form.reason}
            details={form.details}
            submitting={form.submitting}
            errorMessage={form.errorMessage}
            onReasonChange={form.setReason}
            onDetailsChange={form.setDetails}
            onSubmit={(e) => void form.handleSubmit(e)}
            onClose={requestClose}
          />
        )}
      </div>
    </dialog>
  );
}

// Hộp thoại báo cáo vi phạm (native <dialog>, tải động qua React.lazy trên S5 theo BR-046 & NFR-1).
export function ReportAbuseDialog({ isOpen, ...rest }: ReportAbuseDialogProps) {
  return isOpen ? <ReportDialogContent {...rest} /> : null;
}
