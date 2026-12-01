import {
  handleSpaLinkClick,
  navigateToAppRoute,
  readCurrentLocationSearch,
} from '@web/shared/routing/appRoute.js';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type {
  AuthErrorBanner,
  TransientSceneDraftSnapshot,
} from '../../application/orchestrateAuthOnboarding.js';
import {
  createHttpAuthApiAdapter,
  createSessionDraftStorageAdapter,
} from '../../infrastructure/httpAuthAdapter.js';

export function useAuthPageContext(rawSearch?: string) {
  const apiPort = useMemo(() => createHttpAuthApiAdapter(), []);
  const storage = useMemo(() => createSessionDraftStorageAdapter(), []);
  const effectiveSearch = rawSearch ?? readCurrentLocationSearch();
  return { apiPort, storage, effectiveSearch };
}

export function useAuthScreenLoader<TState extends { readonly kind: string }>(
  initialViewState: TState | undefined,
  loader: () => Promise<TState | { readonly kind: 'redirect'; readonly to: string }>,
): [TState, React.Dispatch<React.SetStateAction<TState>>] {
  const [viewState, setViewState] = useState<TState>(
    () => initialViewState ?? ({ kind: 'loading' } as TState),
  );

  useEffect(() => {
    if (initialViewState) return;
    let active = true;
    void loader().then((next) => {
      if (!active) return;
      if (next.kind === 'redirect' && 'to' in next) {
        navigateToAppRoute(next.to);
        return;
      }
      setViewState(next as TState);
    });
    return () => {
      active = false;
    };
  }, [initialViewState, loader]);

  return [viewState, setViewState];
}

export function AuthPageShell({
  backToPath,
  isReady,
  loadingText,
  children,
}: {
  readonly backToPath: string;
  readonly isReady: boolean;
  readonly loadingText: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="vs-auth-page" data-theme="dark">
      <header className="vs-auth-header">
        <a className="vs-auth-header__brand" href="/" onClick={(e) => handleSpaLinkClick(e, '/')}>
          VibeStage
        </a>
        <a
          className="vs-auth-header__back"
          href={backToPath}
          data-testid="auth-back-studio-link"
          onClick={(e) => handleSpaLinkClick(e, backToPath)}
        >
          ← Back to Studio
        </a>
      </header>
      <main className="vs-auth-main">
        {isReady ? (
          children
        ) : (
          <section className="vs-auth-card" aria-busy="true">
            <p className="vs-auth-subtitle">{loadingText}</p>
          </section>
        )}
      </main>
    </div>
  );
}

export function AuthDraftPreservedBadge({ draft }: { readonly draft: TransientSceneDraftSnapshot }) {
  return (
    <div className="vs-auth-draft-pill" data-testid="login-draft-preserved-badge">
      <span className="vs-auth-draft-pill__dot" aria-hidden="true" />
      <span>
        Your scene draft is safely preserved · <strong>{draft.presetName}</strong>
      </span>
      <span className="vs-auth-mono-tag">{draft.presetTier.toUpperCase()}</span>
    </div>
  );
}

export function AuthErrorAlert({
  banner,
  testId,
}: {
  readonly banner: AuthErrorBanner;
  readonly testId: string;
}) {
  return (
    <div className="vs-auth-error-box" role="alert" data-testid={testId}>
      <span className="vs-auth-error-box__code">{banner.code}</span>
      <span>{banner.message}</span>
    </div>
  );
}

export function GitHubMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M8 0C3.58 0 0 3.58 0 8a8 8 0 0 0 5.47 7.59c.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.5-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.5 7.5 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8 8 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  );
}

export function GoogleMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M15.68 8.18c0-.57-.05-1.11-.14-1.64H8v3.1h4.3a3.68 3.68 0 0 1-1.6 2.41v2h2.59c1.51-1.39 2.39-3.44 2.39-5.87ZM8 16c2.16 0 3.97-.72 5.29-1.95l-2.59-2c-.72.48-1.63.76-2.7.76-2.08 0-3.84-1.4-4.47-3.29H.86v2.07A8 8 0 0 0 8 16ZM3.53 9.52A4.8 4.8 0 0 1 3.28 8c0-.53.09-1.04.25-1.52V4.41H.86A8 8 0 0 0 0 8c0 1.29.31 2.51.86 3.59l2.67-2.07ZM8 3.18c1.17 0 2.23.4 3.06 1.2l2.3-2.3A7.97 7.97 0 0 0 8 0 8 8 0 0 0 .86 4.41l2.67 2.07C4.16 4.59 5.92 3.18 8 3.18Z" />
    </svg>
  );
}
