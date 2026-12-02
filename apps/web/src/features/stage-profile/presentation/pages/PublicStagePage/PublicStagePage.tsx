import { PRODUCT_EVENT_NAME, type PublicStageBlockDto, type PublicStageViewDto } from '@vibestage/contracts';
import { trackEvent } from '@web/shared/analytics/trackEvent.js';
import { handleSpaLinkClick } from '@web/shared/routing/appRoute.js';
import { useEffect, useState } from 'react';
import {
  buildInitialsMonogram,
  loadPublicStageProfile,
  resolveSafeBlockLink,
  resolveSafePosterUrl,
  type PublicStageLoadState,
} from '../../../application/orchestratePublicStage.js';
import { createHttpPublicStageAdapter } from '../../../infrastructure/httpPublicStageAdapter.js';
import './PublicStagePage.css';

const PUBLIC_STAGE_PORT = createHttpPublicStageAdapter();
const FOOTER_BADGE_HREF = '/?ref=footer';

type StageTheme = 'light' | 'dark';

interface PublicStagePageProps {
  readonly handle: string;
  readonly initialState?: PublicStageLoadState;
}

function ThemeToggle({
  theme,
  onChange,
}: {
  readonly theme: StageTheme;
  readonly onChange: (next: StageTheme) => void;
}) {
  return (
    <div className="vs-pub-theme" role="group" aria-label="Stage appearance">
      <span className="vs-pub-theme__lbl">Appearance</span>
      <div className="vs-pub-theme__seg">
        {(['light', 'dark'] as const).map((mode) => (
          <button
            key={mode}
            type="button"
            className={`vs-pub-theme__btn${theme === mode ? ' vs-pub-theme__btn--on' : ''}`}
            aria-pressed={theme === mode}
            data-testid={`public-stage-theme-${mode}`}
            onClick={() => onChange(mode)}
          >
            {mode === 'light' ? 'Light' : 'Dark'}
          </button>
        ))}
      </div>
    </div>
  );
}

function PublicStageBlockTile({
  block,
  isHero,
}: {
  readonly block: PublicStageBlockDto;
  readonly isHero: boolean;
}) {
  const safePosterUrl = resolveSafePosterUrl(block.posterUrl);
  const safeLink = resolveSafeBlockLink(block.targetUrl);
  return (
    <article
      className={`vs-pub-tile vs-pub-tile--${block.gridSpan}`}
      data-grid-span={block.gridSpan}
      data-testid={`public-stage-block-${block.sceneId}`}
    >
      <div className="vs-pub-media">
        {safePosterUrl ? (
          <img
            className="vs-pub-poster"
            src={safePosterUrl}
            width={block.posterWidth ?? 1080}
            height={block.posterHeight ?? 1350}
            alt={block.title}
            fetchPriority={isHero ? 'high' : undefined}
            loading={isHero ? undefined : 'lazy'}
            decoding="async"
          />
        ) : (
          <div className="vs-pub-poster-ph" aria-hidden="true">
            <span className="vs-pub-poster-ring" />
          </div>
        )}
      </div>
      <div className="vs-pub-foot">
        <h2 className="vs-pub-card-title">{block.title}</h2>
        {safeLink ? (
          <a
            className="vs-pub-card-link"
            href={safeLink.href}
            target={safeLink.external ? '_blank' : undefined}
            rel={safeLink.external ? 'noopener noreferrer' : undefined}
            data-testid={`public-stage-link-${block.sceneId}`}
          >
            <span>{safeLink.label}</span>
            <span aria-hidden="true">{safeLink.external ? '↗' : '→'}</span>
          </a>
        ) : null}
      </div>
    </article>
  );
}

function PublicStageReadyView({
  profile,
  theme,
  onThemeChange,
}: {
  readonly profile: PublicStageViewDto;
  readonly theme: StageTheme;
  readonly onThemeChange: (next: StageTheme) => void;
}) {
  const initials = buildInitialsMonogram(profile.displayName, profile.handle);
  return (
    <main className="vs-pub-shell">
      <aside className="vs-pub-side" aria-label="Creator profile">
        <div className="vs-pub-avatar" aria-hidden="true" data-testid="public-stage-monogram">
          {initials}
        </div>
        <h1 className="vs-pub-name" data-testid="public-stage-name">
          {profile.displayName}
        </h1>
        <p className="vs-pub-handle" data-testid="public-stage-handle">
          @{profile.handle}
        </p>
        {profile.bio ? <p className="vs-pub-bio">{profile.bio}</p> : null}
        <ThemeToggle theme={theme} onChange={onThemeChange} />
        {profile.showFooterBadge ? (
          <a
            className="vs-pub-badge"
            href={FOOTER_BADGE_HREF}
            data-testid="public-stage-footer-badge"
            onClick={(e) => {
              trackEvent(PRODUCT_EVENT_NAME.BADGE_CLICKED, { ref: 'footer' });
              handleSpaLinkClick(e, FOOTER_BADGE_HREF);
            }}
          >
            <span className="vs-pub-badge__dot" aria-hidden="true" />
            <span>Made with VibeStage</span>
          </a>
        ) : null}
      </aside>
      <section className="vs-pub-grid" aria-label="Interactive 3D showcase" data-testid="public-stage-grid">
        {profile.blocks.map((block, index) => (
          <PublicStageBlockTile key={block.id} block={block} isHero={index === 0} />
        ))}
      </section>
    </main>
  );
}

function PublicStageSkeleton() {
  return (
    <main className="vs-pub-shell" aria-busy="true" data-testid="public-stage-loading">
      <aside className="vs-pub-side">
        <div className="vs-pub-sk vs-pub-sk--av" />
        <div className="vs-pub-sk vs-pub-sk--h1" />
        <div className="vs-pub-sk" />
        <div className="vs-pub-sk vs-pub-sk--bio" />
      </aside>
      <section className="vs-pub-grid" aria-label="Loading stage blocks">
        <div className="vs-pub-sk vs-pub-tile vs-pub-tile--2x1" />
        <div className="vs-pub-sk vs-pub-tile vs-pub-tile--1x1" />
        <div className="vs-pub-sk vs-pub-tile vs-pub-tile--1x1" />
      </section>
    </main>
  );
}

function PublicStageStatusCard({
  state,
  onRetry,
}: {
  readonly state: Extract<PublicStageLoadState, { readonly status: 'not_found' | 'error' }>;
  readonly onRetry: () => void;
}) {
  if (state.status === 'not_found') {
    return (
      <main className="vs-pub-center">
        <section className="vs-pub-status" data-testid="public-stage-not-found">
          <div className="vs-pub-status__copy">
            <span className="vs-pub-status__code">404 · {state.code}</span>
            <h1 className="vs-pub-status__title">This stage is unavailable</h1>
            <p className="vs-pub-status__desc">This profile does not exist or has been temporarily paused.</p>
          </div>
          <a
            className="vs-pub-cta"
            href="/"
            data-testid="public-stage-explore-link"
            onClick={(e) => handleSpaLinkClick(e, '/')}
          >
            Explore VibeStage →
          </a>
        </section>
      </main>
    );
  }
  return (
    <main className="vs-pub-center">
      <section className="vs-pub-status" role="alert" data-testid="public-stage-error">
        <div className="vs-pub-status__copy">
          <span className="vs-pub-status__code">CONNECTION ERROR</span>
          <h1 className="vs-pub-status__title">Unable to load this stage</h1>
          <p className="vs-pub-status__desc">{state.message}</p>
        </div>
        <button type="button" className="vs-pub-cta" onClick={onRetry}>
          Try again
        </button>
      </section>
    </main>
  );
}

// Màn hình S5 Hồ sơ Công khai (/stages/:handle): mặc định Light #FAFAFA, hiển thị tức thì ScenePoster & nhãn BR-031.
export function PublicStagePage({ handle, initialState }: PublicStagePageProps) {
  const [theme, setTheme] = useState<StageTheme>('light');
  const [reloadNonce, setReloadNonce] = useState(0);
  const requestKey = `${handle}:${reloadNonce}`;
  const [loaded, setLoaded] = useState<{ readonly forKey: string; readonly state: PublicStageLoadState }>(
    () => ({ forKey: requestKey, state: initialState ?? { status: 'loading' } }),
  );
  const activeState: PublicStageLoadState =
    loaded.forKey === requestKey ? loaded.state : { status: 'loading' };

  useEffect(() => {
    if (initialState && reloadNonce === 0) return;
    let active = true;
    void loadPublicStageProfile(handle, PUBLIC_STAGE_PORT).then((next) => {
      if (active) setLoaded({ forKey: requestKey, state: next });
    });
    return () => {
      active = false;
    };
  }, [handle, initialState, reloadNonce, requestKey]);

  return (
    <div className="vs-pub-page" data-theme={theme} data-testid="public-stage-page">
      {activeState.status === 'loading' ? <PublicStageSkeleton /> : null}
      {activeState.status === 'ready' ? (
        <PublicStageReadyView profile={activeState.profile} theme={theme} onThemeChange={setTheme} />
      ) : null}
      {activeState.status === 'not_found' || activeState.status === 'error' ? (
        <PublicStageStatusCard state={activeState} onRetry={() => setReloadNonce((n) => n + 1)} />
      ) : null}
    </div>
  );
}
