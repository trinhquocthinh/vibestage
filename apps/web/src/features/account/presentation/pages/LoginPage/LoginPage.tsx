import { OAUTH_PROVIDER, type OAuthProvider } from '@vibestage/contracts';
import { useCallback } from 'react';
import {
  loadLoginScreenState,
  resolveGuestBackToStudioPath,
  startProviderOAuthFlow,
  type LoginScreenViewState,
} from '../../../application/orchestrateAuthOnboarding.js';
import {
  AuthDraftPreservedBadge,
  AuthErrorAlert,
  AuthPageShell,
  GitHubMark,
  GoogleMark,
  useAuthPageContext,
  useAuthScreenLoader,
} from '../../components/AuthPageChrome.js';
import '../AuthFlowLayout.css';

interface LoginPageProps {
  readonly search?: string | undefined;
  readonly initialViewState?: LoginScreenViewState | undefined;
}

function OAuthButton({
  provider,
  label,
  testId,
  connectingProvider,
  onSelect,
}: {
  readonly provider: OAuthProvider;
  readonly label: string;
  readonly testId: string;
  readonly connectingProvider: OAuthProvider | null;
  readonly onSelect: (provider: OAuthProvider) => void;
}) {
  const isThisConnecting = connectingProvider === provider;
  return (
    <button
      type="button"
      className="vs-auth-oauth-btn"
      data-testid={testId}
      disabled={connectingProvider !== null}
      onClick={() => onSelect(provider)}
    >
      {isThisConnecting ? (
        <span className="vs-auth-spinner" aria-hidden="true" />
      ) : provider === OAUTH_PROVIDER.GITHUB ? (
        <GitHubMark />
      ) : (
        <GoogleMark />
      )}
      <span>{isThisConnecting ? 'Connecting...' : label}</span>
    </button>
  );
}

function LoginCardSection({
  readyState,
  onStartOAuth,
}: {
  readonly readyState: Extract<LoginScreenViewState, { readonly kind: 'ready' }>;
  readonly onStartOAuth: (provider: OAuthProvider) => void;
}) {
  return (
    <section className="vs-auth-card" aria-labelledby="login-heading">
      {readyState.draft ? <AuthDraftPreservedBadge draft={readyState.draft} /> : null}
      <div>
        <h1 id="login-heading" className="vs-auth-title">
          Sign in to save your scene
        </h1>
        <p className="vs-auth-subtitle">
          Passwordless OAuth 2.0 PKCE authentication. Keep editing right where you left off.
        </p>
      </div>
      <div className="vs-auth-providers">
        <OAuthButton
          provider={OAUTH_PROVIDER.GITHUB}
          label="Continue with GitHub"
          testId="oauth-github-btn"
          connectingProvider={readyState.connectingProvider}
          onSelect={onStartOAuth}
        />
        <OAuthButton
          provider={OAUTH_PROVIDER.GOOGLE}
          label="Continue with Google"
          testId="oauth-google-btn"
          connectingProvider={readyState.connectingProvider}
          onSelect={onStartOAuth}
        />
      </div>
      {readyState.errorBanner ? (
        <AuthErrorAlert banner={readyState.errorBanner} testId="login-error-banner" />
      ) : null}
    </section>
  );
}

// Màn hình đăng nhập OAuth 2.0 PKCE S7 (/login), bảo toàn nguyên vẹn transientDraft trong sessionStorage.
export function LoginPage({ search, initialViewState }: LoginPageProps) {
  const { apiPort, storage, effectiveSearch } = useAuthPageContext(search);
  const loadState = useCallback(
    () => loadLoginScreenState(apiPort, storage, effectiveSearch),
    [apiPort, storage, effectiveSearch],
  );
  const [viewState, setViewState] = useAuthScreenLoader(initialViewState, loadState);

  const handleStartOAuth = useCallback(
    async (provider: OAuthProvider) => {
      if (viewState.kind !== 'ready' || viewState.connectingProvider !== null) return;
      setViewState({ ...viewState, connectingProvider: provider, errorBanner: null });
      const result = await startProviderOAuthFlow(provider, viewState.redirectPath, apiPort);
      if (result.ok) {
        window.location.assign(result.authorizeUrl);
        return;
      }
      setViewState({ ...viewState, connectingProvider: null, errorBanner: result.errorBanner });
    },
    [apiPort, setViewState, viewState],
  );

  return (
    <AuthPageShell
      backToPath={
        viewState.kind === 'ready' ? resolveGuestBackToStudioPath(viewState.redirectPath) : '/studio'
      }
      isReady={viewState.kind === 'ready'}
      loadingText="Checking authentication session..."
    >
      {viewState.kind === 'ready' ? (
        <LoginCardSection readyState={viewState} onStartOAuth={(p) => void handleStartOAuth(p)} />
      ) : null}
    </AuthPageShell>
  );
}
