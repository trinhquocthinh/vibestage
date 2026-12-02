import { useEffect, useState, type MouseEvent } from 'react';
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

function FormActions(
  p: StageProfileFormProps & { readonly liveHref?: string | undefined; readonly locked: boolean },
) {
  const [copied, setCopied] = useState(false);
  const busy = p.ready.isSubmitting;
  const disabled = busy || p.locked;
  const liveLinkProps = p.liveHref
    ? { href: p.liveHref, target: '_blank' as const, rel: 'noopener noreferrer' }
    : { href: '#', 'aria-disabled': true, tabIndex: -1, onClick: (e: MouseEvent) => e.preventDefault() };

  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(t);
  }, [copied]);

  const onCopy = () => {
    if (!p.liveHref) return;
    void navigator.clipboard
      ?.writeText(`${window.location.origin}${p.liveHref}`)
      .then(() => setCopied(true))
      .catch(() => undefined);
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
        {copied ? 'Copied' : 'Copy Link'}
      </button>
      <a
        className={`vs-stage-btn vs-stage-btn--ghost${p.liveHref ? '' : ' vs-stage-btn--off'}`}
        data-testid="stage-view-live-link"
        {...liveLinkProps}
      >
        View Live →
      </a>
      <button
        type="button"
        className="vs-stage-btn vs-stage-btn--sec"
        data-testid="stage-save-draft-btn"
        disabled={disabled}
        onClick={() => p.onSubmit('draft')}
      >
        {busy ? 'Saving...' : 'Save Draft'}
      </button>
      <button
        type="button"
        className="vs-stage-btn vs-stage-btn--pri"
        data-testid="stage-publish-btn"
        disabled={disabled}
        onClick={() => p.onSubmit('published')}
      >
        {busy ? 'Publishing...' : 'Publish Stage'}
      </button>
    </div>
  );
}

function HandleField(p: StageProfileFormProps & { readonly locked: boolean }) {
  const [inlineErr, setInlineErr] = useState<string | null>(null);
  const { draft, errors } = p.ready;
  const err = errors.handle ?? inlineErr;
  return (
    <div className="vs-stage-field">
      <label className="vs-stage-lbl" htmlFor="stage-handle-input">
        <span>Public Handle</span>
        <span className="vs-stage-mono">stages/&lt;handle&gt;</span>
      </label>
      <div className={`vs-stage-handle${err ? ' vs-stage-handle--err' : ''}`}>
        <span className="vs-stage-handle__pre" aria-hidden="true">
          /stages/
        </span>
        <input
          id="stage-handle-input"
          data-testid="stage-handle-input"
          className="vs-stage-handle__in"
          value={draft.handle}
          disabled={p.locked}
          placeholder="minh-design"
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
      {err ? (
        <div className="vs-stage-alert" role="alert" data-testid="stage-handle-error">
          {err}
        </div>
      ) : null}
    </div>
  );
}

function DisplayNameField(p: StageProfileFormProps & { readonly locked: boolean }) {
  const { draft, errors } = p.ready;
  return (
    <div className="vs-stage-field">
      <label className="vs-stage-lbl" htmlFor="stage-display-name-input">
        <span>Display Name</span>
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
        <div className="vs-stage-alert" role="alert" data-testid="stage-display-name-error">
          {errors.displayName}
        </div>
      ) : (
        <p className="vs-stage-help">Shown at the top of your public Stage Bento page.</p>
      )}
    </div>
  );
}

function BioAndFooterFields(p: StageProfileFormProps & { readonly locked: boolean }) {
  const { draft, errors, user } = p.ready;
  const isPro = user.subscriptionPlan === 'pro';
  const on = isPro && draft.hideFooterBadge;
  return (
    <>
      <div className="vs-stage-field vs-stage-full">
        <label className="vs-stage-lbl" htmlFor="stage-bio-input">
          <span>Short Bio</span>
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
          placeholder="Creative technologist building interactive WebGL micro-experiences."
          aria-invalid={Boolean(errors.bio)}
          onChange={(e) => {
            p.onDraftChange({ bio: e.target.value });
            p.onClearFieldError('bio');
          }}
        />
        {errors.bio ? (
          <div className="vs-stage-alert" role="alert" data-testid="stage-bio-error">
            {errors.bio}
          </div>
        ) : null}
      </div>
      <div className="vs-stage-toggle vs-stage-full">
        <div className="vs-stage-row">
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-label='Hide "Made with VibeStage" footer badge'
            data-testid="stage-hide-footer-toggle"
            className={`vs-stage-sw${on ? ' vs-stage-sw--on' : ''}`}
            disabled={!isPro || p.locked}
            onClick={() => p.onDraftChange({ hideFooterBadge: !draft.hideFooterBadge })}
          >
            <span className="vs-stage-sw__trk" aria-hidden="true">
              <span className="vs-stage-sw__dot" />
            </span>
          </button>
          <span className="vs-stage-toggle__lbl">Hide &ldquo;Made with VibeStage&rdquo; footer badge</span>
          <span className="vs-stage-pro">PRO</span>
        </div>
        <span className="vs-stage-mono">{isPro ? 'Enabled for your Pro plan' : 'Available on Pro plan'}</span>
      </div>
    </>
  );
}

// Bảng danh tính hồ sơ công khai & thanh công bố cho màn S4 (/builder) bám thiết kế Stitch và tokens.css.
export function StageProfileForm(props: StageProfileFormProps) {
  const { profile, profileViews } = props.ready;
  const status = profile?.status ?? 'draft';
  const suspended = status === 'suspended';
  const safeHandle = profile?.handle && !validateHandleInline(profile.handle) ? profile.handle : null;
  const liveHref =
    status === 'published' && safeHandle ? `/stages/${encodeURIComponent(safeHandle)}` : undefined;

  return (
    <section className="vs-stage-card" aria-labelledby="stage-builder-heading">
      <div className="vs-stage-hd">
        <div className="vs-stage-row">
          <h1 id="stage-builder-heading" className="vs-stage-h1">
            Stage Profile Builder
          </h1>
          <span className={`vs-stage-badge vs-stage-badge--${status}`} data-testid="stage-status-badge">
            <span className="vs-stage-dot" aria-hidden="true" />
            {status.toUpperCase()}
          </span>
          <span className="vs-stage-sep" aria-hidden="true">
            |
          </span>
          <span className="vs-stage-mono" data-testid="stage-meta-stats">
            {profileViews} PROFILE VIEWS · {props.quota.activeCount}/{props.quota.effectiveMax} ACTIVE BLOCKS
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
