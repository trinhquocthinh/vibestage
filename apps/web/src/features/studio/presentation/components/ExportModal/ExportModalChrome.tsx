import { useRef, type KeyboardEvent } from 'react';
import type { SocialExporterState } from '../../../application/useSocialExporter.js';

export type ExportModalTab = 'social' | 'web_code';

export function resolveProgressInfo(state: SocialExporterState): {
  readonly percent: number;
  readonly label: string;
} {
  const total = Math.max(1, state.totalSlides);
  switch (state.status) {
    case 'authorizing':
      return { percent: 15, label: 'Authorizing export quota...' };
    case 'rendering':
      return {
        percent: Math.min(80, Math.round((Math.max(1, state.currentSlide) / total) * 75) + 10),
        label: `Rendering slide ${Math.max(1, state.currentSlide)}/${total}...`,
      };
    case 'packaging':
      return { percent: 88, label: 'Packaging Carousel ZIP...' };
    case 'committing':
      return { percent: 95, label: 'Finalizing export quota...' };
    case 'succeeded':
      return { percent: 100, label: 'Export ready' };
    default:
      return { percent: 0, label: 'Ready to export' };
  }
}

export function ExportModalHeader(props: {
  readonly presetName: string;
  readonly remainingQuota: number;
  readonly maxDailyQuota?: number | undefined;
  readonly isExporting: boolean;
  readonly onClose: () => void;
}) {
  const maxDaily = props.maxDailyQuota ?? 3;
  return (
    <header className="vs-export-header">
      <div className="vs-export-header__left">
        <h2 id="vs-export-modal-title" className="vs-export-header__title">
          Export Launch Kit
        </h2>
        <span className="vs-export-header__preset">{props.presetName}</span>
      </div>
      <div className="vs-export-header__right">
        <span className="vs-export-quota-pill" data-testid="export-quota-pill">
          {props.remainingQuota}/{maxDaily} exports left today · Resets 00:00 UTC
        </span>
        <button
          type="button"
          className="vs-export-close-btn"
          aria-label="Close export modal"
          data-testid="export-modal-close"
          disabled={props.isExporting}
          onClick={props.onClose}
        >
          ×
        </button>
      </div>
    </header>
  );
}

export function ExportModalTabs(props: {
  readonly activeTab: ExportModalTab;
  readonly isBusy?: boolean | undefined;
  readonly onSelectTab: (tab: ExportModalTab) => void;
}) {
  const socialTabRef = useRef<HTMLButtonElement | null>(null);
  const webCodeTabRef = useRef<HTMLButtonElement | null>(null);
  const isBusy = props.isBusy ?? false;

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (isBusy || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
    event.preventDefault();
    const nextTab: ExportModalTab = props.activeTab === 'social' ? 'web_code' : 'social';
    props.onSelectTab(nextTab);
    (nextTab === 'social' ? socialTabRef : webCodeTabRef).current?.focus();
  };
  return (
    <div className="vs-export-tabs" role="tablist" aria-label="Export formats">
      <button
        ref={socialTabRef}
        id="vs-export-tab-social"
        type="button"
        role="tab"
        aria-controls="vs-export-panel-social"
        data-autofocus={props.activeTab === 'social' ? 'true' : undefined}
        aria-selected={props.activeTab === 'social'}
        tabIndex={props.activeTab === 'social' ? 0 : -1}
        disabled={isBusy && props.activeTab !== 'social'}
        data-testid="export-tab-social"
        className={`vs-export-tab${props.activeTab === 'social' ? ' vs-export-tab--active' : ''}`}
        onClick={() => {
          if (!isBusy) props.onSelectTab('social');
        }}
        onKeyDown={handleKeyDown}
      >
        Social Kit
      </button>
      <button
        ref={webCodeTabRef}
        id="vs-export-tab-webcode"
        type="button"
        role="tab"
        aria-controls="vs-export-panel-webcode"
        data-autofocus={props.activeTab === 'web_code' ? 'true' : undefined}
        aria-selected={props.activeTab === 'web_code'}
        tabIndex={props.activeTab === 'web_code' ? 0 : -1}
        disabled={isBusy && props.activeTab !== 'web_code'}
        data-testid="export-tab-webcode"
        className={`vs-export-tab${props.activeTab === 'web_code' ? ' vs-export-tab--active' : ''}`}
        onClick={() => {
          if (!isBusy) props.onSelectTab('web_code');
        }}
        onKeyDown={handleKeyDown}
      >
        <span>Web Code</span>
        <span className="vs-export-coming-pill">Coming Soon</span>
      </button>
    </div>
  );
}

export function ExportErrorAlert(props: {
  readonly state: SocialExporterState;
  readonly waitlistJoined: boolean;
  readonly onJoinProWaitlist: () => void;
}) {
  if (props.state.status !== 'error' || !props.state.errorCode) return null;
  const code = props.state.errorCode;
  const isQuota = code === 'ERR_DAILY_QUOTA_EXCEEDED';
  const isPro = code === 'ERR_PRO_PLAN_REQUIRED';
  return (
    <div className="vs-export-alert" role="alert" data-testid="export-error-banner">
      <div className="vs-export-alert__row">
        <span className="vs-export-alert__code">{code}</span>
        <span>{props.state.errorMessage}</span>
      </div>
      {isQuota ? (
        <p className="vs-export-alert__hint">
          Daily export quota resets at <strong>00:00 UTC</strong>. Upgrade to <strong>Pro $9/mo</strong> for
          higher daily limits.
        </p>
      ) : null}
      {isPro ? (
        <p className="vs-export-alert__hint">
          <strong>Pro $9/mo</strong> unlocks PRO presets, 2x/4x resolution, custom @handle, and clean exports.
        </p>
      ) : null}
      {!isQuota && !isPro ? (
        <p className="vs-export-alert__hint">
          No export credit was deducted for this failed attempt (BR-025).
        </p>
      ) : null}
      {isQuota || isPro ? (
        <button
          type="button"
          className="vs-export-btn-pro"
          disabled={props.waitlistJoined}
          onClick={props.onJoinProWaitlist}
        >
          {props.waitlistJoined ? 'On Pro $9/mo Early Access List' : 'Upgrade to Pro $9/mo'}
        </button>
      ) : null}
    </div>
  );
}

export function WebCodeComingSoonPanel({ onBackToSocial }: { readonly onBackToSocial: () => void }) {
  return (
    <section
      id="vs-export-panel-webcode"
      className="vs-export-webcode"
      role="tabpanel"
      aria-labelledby="vs-export-tab-webcode"
      data-testid="export-webcode-panel"
    >
      <span className="vs-export-coming-pill">Coming Soon · v1.1</span>
      <h3 className="vs-export-webcode__title">Web Embed &amp; Clean Code Bundle arrive in v1.1</h3>
      <p className="vs-export-webcode__desc">
        In v1.1 you will copy lightweight embed snippets or download a self-contained Clean Bundle ZIP with an
        AI Prompt and LICENSE.md directly from Studio.
      </p>
      <button
        type="button"
        className="vs-export-btn-primary"
        data-testid="export-back-to-social"
        onClick={onBackToSocial}
      >
        Back to Social Kit
      </button>
    </section>
  );
}

export function ExportModalFooter(props: {
  readonly percent: number;
  readonly label: string;
  readonly isExporting: boolean;
  readonly isSubmitDisabled: boolean;
  readonly submitLabel: string;
  readonly onCancel: () => void;
  readonly onSubmit: () => void;
}) {
  return (
    <footer className="vs-export-footer">
      <div
        className="vs-export-progress-track"
        role="progressbar"
        aria-labelledby="vs-export-progress-label"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={props.percent}
        data-testid="export-progress-bar"
      >
        <div className="vs-export-progress-fill" style={{ width: `${props.percent}%` }} />
      </div>
      <div className="vs-export-footer__row">
        <span
          id="vs-export-progress-label"
          className="vs-export-progress-label"
          data-testid="export-progress-label"
        >
          {props.label}
        </span>
        <div className="vs-export-footer__actions">
          <button type="button" className="vs-export-btn-secondary" onClick={props.onCancel}>
            {props.isExporting ? 'Cancel Export' : 'Cancel'}
          </button>
          <button
            type="button"
            className="vs-export-btn-primary"
            data-testid="export-submit-btn"
            disabled={props.isSubmitDisabled}
            onClick={props.onSubmit}
          >
            {props.submitLabel}
          </button>
        </div>
      </div>
    </footer>
  );
}
