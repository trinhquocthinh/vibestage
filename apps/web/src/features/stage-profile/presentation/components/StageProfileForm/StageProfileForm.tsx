import { copyTextSafely } from '@web/shared/browser/browserEnvironment.js';
import { useEffect, useState, type MouseEvent } from 'react';
import { BUILDER_PROFILE_STATUS_KEY, getBuilderI18n } from '../../../application/builderI18n.js';
import {
  validateHandleInline,
  type StageBuilderDraft,
  type StageBuilderQuotaInfo,
  type StageBuilderReadyState,
} from '../../../application/orchestrateStageBuilder.js';
import './StageProfileForm.css';

interface StageProfileFormProps {
  readonly ready: StageBuilderReadyState;
  readonly quota: StageBuilderQuotaInfo;
  readonly onDraftChange: (patch: Partial<StageBuilderDraft>) => void;
  readonly onClearFieldError: (field: 'handle' | 'displayName' | 'bio') => void;
  readonly onSubmit: (targetStatus: 'draft' | 'published') => void;
}
const SUBMIT_BTNS = [
  ['draft', 'vs-stage-btn--sec', 'stage-save-draft-btn', 'savingDraft', 'saveDraft'],
  ['published', 'vs-stage-btn--pri', 'stage-publish-btn', 'publishingStage', 'publishStage'],
] as const;
const renderAlert = (msg: string | null | undefined, tid: string) =>
  msg ? (
    <div className="vs-stage-alert" role="alert" data-testid={tid}>
      {msg}
    </div>
  ) : null;
function FormActions(
  p: StageProfileFormProps & { readonly liveHref?: string | undefined; readonly locked: boolean },
) {
  const { tb, tc } = getBuilderI18n();
  const [copied, setCopied] = useState(false);
  const busy = p.ready.isSubmitting;
  const liveLinkProps = p.liveHref
    ? { href: p.liveHref, target: '_blank' as const, rel: 'noopener noreferrer' }
    : { href: '#', 'aria-disabled': true, tabIndex: -1, onClick: (e: MouseEvent) => e.preventDefault() };
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);
  const onCopy = () => {
    if (!p.liveHref) return;
    void copyTextSafely(`${window.location.origin}${p.liveHref}`).then((ok) => {
      if (ok) setCopied(true);
    });
  };
  return (
    <div className="vs-stage-row">
      <button
        type="button"
        className="vs-stage-btn vs-stage-btn--sec"
        data-testid="stage-copy-link-btn"
        disabled={!p.liveHref}
        onClick={onCopy}
      >
        {copied ? tc('copied') : tc('copyLink')}
      </button>
      <a
        className={`vs-stage-btn vs-stage-btn--ghost${p.liveHref ? '' : ' vs-stage-btn--off'}`}
        data-testid="stage-view-live-link"
        {...liveLinkProps}
      >
        {tb('viewLiveLink')}
      </a>
      {SUBMIT_BTNS.map(([target, variant, tid, busyKey, idleKey]) => (
        <button
          key={target}
          type="button"
          className={`vs-stage-btn ${variant}`}
          data-testid={tid}
          disabled={busy || p.locked}
          onClick={() => p.onSubmit(target)}
        >
          {busy ? tb(busyKey) : tb(idleKey)}
        </button>
      ))}
    </div>
  );
}
function HandleField(p: StageProfileFormProps & { readonly locked: boolean }) {
  const { tb } = getBuilderI18n();
  const [inlineErr, setInlineErr] = useState<string | null>(null);
  const { draft, errors } = p.ready;
  const err = errors.handle ?? inlineErr;
  return (
    <div className="vs-stage-field">
      <label className="vs-stage-lbl" htmlFor="stage-handle-input">
        <span>{tb('publicHandleLabel')}</span>
        <span className="vs-stage-mono">{tb('publicHandleHint')}</span>
      </label>
      <div className={`vs-stage-handle${err ? ' vs-stage-handle--err' : ''}`}>
        <span className="vs-stage-handle__pre" aria-hidden="true">
          {tb('publicHandlePrefix')}
        </span>
        <input
          id="stage-handle-input"
          data-testid="stage-handle-input"
          className="vs-stage-handle__in"
          value={draft.handle}
          disabled={p.locked}
          placeholder={tb('publicHandlePlaceholder')}
          maxLength={64}
          aria-invalid={Boolean(err)}
          onChange={(e) => {
            const v = e.target.value;
            p.onDraftChange({ handle: v });
            p.onClearFieldError('handle');
            setInlineErr(v.trim() ? validateHandleInline(v) : null);
          }}
          onBlur={() => {
            if (draft.handle.trim()) setInlineErr(validateHandleInline(draft.handle));
          }}
        />
      </div>
      {renderAlert(err, 'stage-handle-error')}
    </div>
  );
}
function DisplayNameField(p: StageProfileFormProps & { readonly locked: boolean }) {
  const { tb } = getBuilderI18n();
  const { draft, errors } = p.ready;
  return (
    <div className="vs-stage-field">
      <label className="vs-stage-lbl" htmlFor="stage-display-name-input">
        <span>{tb('displayNameLabel')}</span>
        <span className="vs-stage-mono">{draft.displayName.length}/60</span>
      </label>
      <input
        id="stage-display-name-input"
        data-testid="stage-display-name-input"
        className="vs-stage-in"
        value={draft.displayName}
        disabled={p.locked}
        maxLength={60}
        aria-invalid={Boolean(errors.displayName)}
        onChange={(e) => {
          p.onDraftChange({ displayName: e.target.value });
          p.onClearFieldError('displayName');
        }}
      />
      {errors.displayName ? (
        renderAlert(errors.displayName, 'stage-display-name-error')
      ) : (
        <p className="vs-stage-help">{tb('displayNameHelp')}</p>
      )}
    </div>
  );
}
function BioAndFooterFields(p: StageProfileFormProps & { readonly locked: boolean }) {
  const { tb, tc } = getBuilderI18n();
  const { draft, errors, user } = p.ready;
  const isPro = user.subscriptionPlan === 'pro';
  const on = isPro && draft.hideFooterBadge;
  const badgeLabel = tb('hideFooterBadgeLabel');
  return (
    <>
      <div className="vs-stage-field vs-stage-full">
        <label className="vs-stage-lbl" htmlFor="stage-bio-input">
          <span>{tb('shortBioLabel')}</span>
          <span className="vs-stage-mono">{draft.bio.length}/280</span>
        </label>
        <textarea
          id="stage-bio-input"
          data-testid="stage-bio-input"
          rows={2}
          maxLength={280}
          className="vs-stage-in vs-stage-ta"
          value={draft.bio}
          disabled={p.locked}
          placeholder={tb('shortBioPlaceholder')}
          aria-invalid={Boolean(errors.bio)}
          onChange={(e) => {
            p.onDraftChange({ bio: e.target.value });
            p.onClearFieldError('bio');
          }}
        />
        {renderAlert(errors.bio, 'stage-bio-error')}
      </div>
      <div className="vs-stage-toggle vs-stage-full">
        <div className="vs-stage-row">
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-label={badgeLabel}
            data-testid="stage-hide-footer-toggle"
            className={`vs-stage-sw${on ? ' vs-stage-sw--on' : ''}`}
            disabled={!isPro || p.locked}
            onClick={() => p.onDraftChange({ hideFooterBadge: !draft.hideFooterBadge })}
          >
            <span className="vs-stage-sw__trk" aria-hidden="true">
              <span className="vs-stage-sw__dot" />
            </span>
          </button>
          <span className="vs-stage-toggle__lbl">{badgeLabel}</span>
          <span className="vs-stage-pro">{tc('proBadge')}</span>
        </div>
        <span className="vs-stage-mono">
          {isPro ? tb('hideFooterProEnabled') : tb('hideFooterProUpsell')}
        </span>
      </div>
    </>
  );
}
// Bảng danh tính hồ sơ công khai & thanh công bố cho màn S4 (/builder) bám thiết kế Stitch và tokens.css.
export function StageProfileForm(props: StageProfileFormProps) {
  const { tb, tc } = getBuilderI18n();
  const { profile, profileViews } = props.ready;
  const status = profile?.status ?? 'draft';
  const suspended = status === 'suspended';
  const safeHandle = profile?.handle && !validateHandleInline(profile.handle) ? profile.handle : null;
  const liveHref =
    status === 'published' && safeHandle ? `/stages/${encodeURIComponent(safeHandle)}` : undefined;
  const meta = tb('metaStats', {
    views: profileViews,
    active: props.quota.activeCount,
    max: props.quota.effectiveMax,
  });
  return (
    <section className="vs-stage-card" aria-labelledby="stage-builder-heading">
      <div className="vs-stage-hd">
        <div className="vs-stage-row">
          <h1 id="stage-builder-heading" className="vs-stage-h1">
            {tb('pageHeading')}
          </h1>
          <span className={`vs-stage-badge vs-stage-badge--${status}`} data-testid="stage-status-badge">
            <span className="vs-stage-dot" aria-hidden="true" />
            {tc(BUILDER_PROFILE_STATUS_KEY[status])}
          </span>
          <span className="vs-stage-sep" aria-hidden="true">
            |
          </span>
          <span className="vs-stage-mono" data-testid="stage-meta-stats">
            {meta}
          </span>
        </div>
        <FormActions {...props} liveHref={liveHref} locked={suspended} />
      </div>
      <div className="vs-stage-grid">
        <HandleField {...props} locked={suspended} />
        <DisplayNameField {...props} locked={suspended} />
        <BioAndFooterFields {...props} locked={suspended} />
      </div>
    </section>
  );
}
