import { PRODUCT_EVENT_NAME, type PendingRegistrationSummaryDto } from '@vibestage/contracts';
import { trackEvent } from '@web/shared/analytics/trackEvent.js';
import { navigateToAppRoute } from '@web/shared/routing/appRoute.js';
import { useCallback } from 'react';
import {
  loadTermsOnboardingState,
  submitTermsAcceptance,
  type TermsOnboardingViewState,
  type TransientSceneDraftSnapshot,
} from '../../../application/orchestrateAuthOnboarding.js';
import type { AuthApiPort, DraftSessionStoragePort } from '../../../application/ports/authPorts.js';
import {
  AuthErrorAlert,
  AuthPageShell,
  useAuthPageContext,
  useAuthScreenLoader,
} from '../../components/AuthPageChrome.js';
import '../AuthFlowLayout.css';

interface TermsOnboardingPageProps {
  readonly search?: string | undefined;
  readonly initialViewState?: TermsOnboardingViewState | undefined;
}

type ReadyTermsState = Extract<TermsOnboardingViewState, { readonly kind: 'ready' }>;

function VerifiedIdentityStrip({ pending }: { readonly pending: PendingRegistrationSummaryDto }) {
  return (
    <div className="vs-auth-identity-strip" data-testid="terms-identity-card">
      {pending.avatarUrl ? (
        <img className="vs-auth-avatar" src={pending.avatarUrl} alt="" referrerPolicy="no-referrer" />
      ) : null}
      <div className="vs-auth-identity-meta">
        <span className="vs-auth-identity-name">{pending.displayName}</span>
        <span className="vs-auth-identity-email">{pending.email}</span>
      </div>
      <span className="vs-auth-mono-tag">{pending.provider.toUpperCase()} · FREE</span>
    </div>
  );
}

function PreservedDraftStatusBox({ draft }: { readonly draft: TransientSceneDraftSnapshot }) {
  return (
    <div className="vs-auth-draft-box" data-testid="terms-draft-card">
      <div className="vs-auth-draft-box__row">
        <span>
          Ready to save as Draft Scene: <strong>{draft.title || draft.presetName}</strong>
        </span>
        <span className="vs-auth-mono-tag">{draft.presetTier.toUpperCase()}</span>
      </div>
      {draft.presetTier === 'pro' ? (
        <div className="vs-auth-warning-pill">
          <strong>PRO draft preview mode (ERR_PRO_PLAN_REQUIRED):</strong> Your account starts on the Free
          plan. You can keep experimenting in Studio; Pro plan is required to save Pro presets.
        </div>
      ) : null}
    </div>
  );
}

function TermsPrivacyAndCheckbox({
  acceptedTerms,
  onToggleTerms,
}: {
  readonly acceptedTerms: boolean;
  readonly onToggleTerms: (checked: boolean) => void;
}) {
  return (
    <>
      <ul className="vs-auth-rights-list">
        <li>Only your verified email, display name, and saved scenes are stored (zero ID documents).</li>
        <li>Export your full account profile and scenes as JSON anytime from Settings.</li>
        <li>Permanently delete your account and all uploaded R2 assets at any time.</li>
      </ul>
      <label className="vs-auth-terms-label">
        <input
          type="checkbox"
          className="vs-auth-terms-checkbox"
          data-testid="terms-accept-checkbox"
          checked={acceptedTerms}
          onChange={(event) => onToggleTerms(event.target.checked)}
        />
        <span>
          I agree to the{' '}
          <a
            href="/legal/terms"
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'var(--color-accent-text)', textDecoration: 'underline' }}
          >
            Terms of Service
          </a>{' '}
          and{' '}
          <a
            href="/legal/privacy"
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'var(--color-accent-text)', textDecoration: 'underline' }}
          >
            Privacy Policy
          </a>
        </span>
      </label>
    </>
  );
}

function TermsOnboardingCard({
  readyState,
  onToggleTerms,
  onSubmit,
  onCancel,
}: {
  readonly readyState: ReadyTermsState;
  readonly onToggleTerms: (checked: boolean) => void;
  readonly onSubmit: () => void;
  readonly onCancel: () => void;
}) {
  return (
    <section className="vs-auth-card" aria-labelledby="terms-heading">
      <span className="vs-auth-step-tag">STEP 2 OF 2 · NEW ACCOUNT</span>
      <div>
        <h1 id="terms-heading" className="vs-auth-title">
          Confirm terms &amp; sync draft
        </h1>
        <p className="vs-auth-subtitle">
          Review our minimal privacy summary before creating your Free VibeStage workspace.
        </p>
      </div>
      <VerifiedIdentityStrip pending={readyState.pending} />
      {readyState.draft ? <PreservedDraftStatusBox draft={readyState.draft} /> : null}
      <TermsPrivacyAndCheckbox acceptedTerms={readyState.acceptedTerms} onToggleTerms={onToggleTerms} />
      {readyState.errorBanner ? (
        <AuthErrorAlert banner={readyState.errorBanner} testId="terms-error-banner" />
      ) : null}
      <button
        type="button"
        className="vs-auth-primary-btn"
        data-testid="terms-submit-btn"
        disabled={readyState.isSubmitting}
        onClick={onSubmit}
      >
        {readyState.isSubmitting
          ? 'Completing Registration...'
          : readyState.draft
            ? 'Complete Registration & Save Scene'
            : 'Complete Registration'}
      </button>
      <button type="button" className="vs-auth-ghost-btn" data-testid="terms-cancel-btn" onClick={onCancel}>
        Cancel &amp; return to Studio
      </button>
    </section>
  );
}

async function completeAndTrackRegistration(
  viewState: ReadyTermsState,
  apiPort: AuthApiPort,
  storage: DraftSessionStoragePort,
  setViewState: React.Dispatch<React.SetStateAction<TermsOnboardingViewState>>,
): Promise<void> {
  setViewState({ ...viewState, isSubmitting: true, errorBanner: null });
  const result = await submitTermsAcceptance(
    viewState.acceptedTerms,
    viewState.redirectPath,
    apiPort,
    storage,
  );
  if (!result.ok) {
    setViewState({ ...viewState, isSubmitting: false, errorBanner: result.errorBanner });
    return;
  }
  trackEvent(
    PRODUCT_EVENT_NAME.SIGNUP_COMPLETED,
    viewState.draft ? { presetId: viewState.draft.presetId } : undefined,
  );
  navigateToAppRoute(result.redirectPath);
}

// Màn hình S7 (/onboarding/terms): xác nhận điều khoản lần đầu (BR-042) và chuyển giao transientDraft (TC-006..008).
export function TermsOnboardingPage({ search, initialViewState }: TermsOnboardingPageProps) {
  const { apiPort, storage, effectiveSearch } = useAuthPageContext(search);
  const loadState = useCallback(
    () => loadTermsOnboardingState(apiPort, storage, effectiveSearch),
    [apiPort, storage, effectiveSearch],
  );
  const [viewState, setViewState] = useAuthScreenLoader(initialViewState, loadState);

  const handleSubmit = useCallback(() => {
    if (viewState.kind !== 'ready' || viewState.isSubmitting) return;
    void completeAndTrackRegistration(viewState, apiPort, storage, setViewState);
  }, [apiPort, setViewState, storage, viewState]);

  return (
    <AuthPageShell
      backToPath={viewState.kind === 'ready' ? viewState.redirectPath : '/studio'}
      isReady={viewState.kind === 'ready'}
      loadingText="Loading onboarding verification..."
    >
      {viewState.kind === 'ready' ? (
        <TermsOnboardingCard
          readyState={viewState}
          onToggleTerms={(checked) =>
            setViewState({ ...viewState, acceptedTerms: checked, errorBanner: null })
          }
          onSubmit={handleSubmit}
          onCancel={() => navigateToAppRoute(viewState.redirectPath)}
        />
      ) : null}
    </AuthPageShell>
  );
}
