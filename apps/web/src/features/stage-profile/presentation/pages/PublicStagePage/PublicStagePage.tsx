import { PRODUCT_EVENT_NAME, type PublicStageViewDto } from '@vibestage/contracts/public';
import { handleSpaLinkClick } from '@web/shared/routing/appRoute.js';
import { useEffect, useMemo, useState } from 'react';
import {
  buildInitialsMonogram,
  loadPublicStageProfile,
  type PublicStageLoadState,
} from '../../../application/orchestratePublicStage.js';
import { usePublicStageHydration } from '../../../application/usePublicStageHydration.js';
import { usePublicStageRemix } from '../../../application/usePublicStageRemix.js';
import { createHttpPublicStageAdapter } from '../../../infrastructure/httpPublicStageAdapter.js';
import { createStageWebglTileAdapter } from '../../../infrastructure/stageWebglTileAdapter.js';
import { LazySceneTile } from '../../components/LazySceneTile/LazySceneTile.js';
import './PublicStagePage.css';

const PUBLIC_STAGE_PORT = createHttpPublicStageAdapter();
const STAGE_WEBGL_PORT = createStageWebglTileAdapter();
const FOOTER_BADGE_HREF = '/?ref=footer';

type StageTheme = 'light' | 'dark';

interface PublicStagePageProps {
  readonly handle: string;
  readonly search?: string;
  readonly initialState?: PublicStageLoadState;
}

function trackFooterBadgeClick(): void {
  void import('@web/shared/analytics/trackEvent.js').then(({ trackEvent }) => {
    trackEvent(PRODUCT_EVENT_NAME.BADGE_CLICKED, { ref: 'footer' });
  });
}

function PublicStageSidebar(p: {
  readonly profile: PublicStageViewDto;
  readonly theme: StageTheme;
  readonly onThemeChange: (next: StageTheme) => void;
}) {
  const { profile, theme, onThemeChange } = p;
  return (
    <aside className="vs-pub-side" aria-label="Creator profile">
      <div className="vs-pub-avatar" aria-hidden="true" data-testid="public-stage-monogram">
        {buildInitialsMonogram(profile.displayName, profile.handle)}
      </div>
      <h1 className="vs-pub-name" data-testid="public-stage-name">
        {profile.displayName}
      </h1>
      <p className="vs-pub-handle" data-testid="public-stage-handle">
        @{profile.handle}
      </p>
      {profile.bio ? <p className="vs-pub-bio">{profile.bio}</p> : null}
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
              onClick={() => onThemeChange(mode)}
            >
              {mode === 'light' ? 'Light' : 'Dark'}
            </button>
          ))}
        </div>
      </div>
      {profile.showFooterBadge ? (
        <a
          className="vs-pub-badge"
          href={FOOTER_BADGE_HREF}
          data-testid="public-stage-footer-badge"
          onClick={(e) => {
            trackFooterBadgeClick();
            handleSpaLinkClick(e, FOOTER_BADGE_HREF);
          }}
        >
          <span className="vs-pub-badge__dot" aria-hidden="true" />
          <span>Made with VibeStage</span>
        </a>
      ) : null}
    </aside>
  );
}

function PublicStageReadyView(p: {
  readonly profile: PublicStageViewDto;
  readonly search: string;
  readonly theme: StageTheme;
  readonly onThemeChange: (next: StageTheme) => void;
}) {
  const blockIds = useMemo(() => p.profile.blocks.map((b) => b.id), [p.profile.blocks]);
  const hydration = usePublicStageHydration(blockIds, STAGE_WEBGL_PORT);
  const { remixingSceneId, remixErrors, handleRemixBlock } = usePublicStageRemix(
    p.profile,
    p.search,
    PUBLIC_STAGE_PORT,
  );

  return (
    <main className="vs-pub-shell">
      <PublicStageSidebar profile={p.profile} theme={p.theme} onThemeChange={p.onThemeChange} />
      <section className="vs-pub-grid" aria-label="Interactive 3D showcase" data-testid="public-stage-grid">
        {p.profile.blocks.map((block, index) => (
          <LazySceneTile
            key={block.id}
            block={block}
            isHero={index === 0}
            isActive={hydration.activeBlockId === block.id}
            prefersReducedMotion={hydration.prefersReducedMotion}
            webglPort={STAGE_WEBGL_PORT}
            onTileRef={hydration.registerTileRef}
            onPrefer={hydration.preferBlock}
            onContextLost={hydration.markContextLost}
            onRemix={handleRemixBlock}
            isRemixing={remixingSceneId === block.sceneId}
            remixDisabled={remixingSceneId !== null}
            remixError={remixErrors[block.sceneId] ?? null}
          />
        ))}
      </section>
    </main>
  );
}

function PublicStageStatusCard(p: {
  readonly state: Extract<PublicStageLoadState, { readonly status: 'not_found' | 'error' }>;
  readonly onRetry: () => void;
}) {
  const nf = p.state.status === 'not_found';
  return (
    <main className="vs-pub-center">
      <section
        className="vs-pub-status"
        role={nf ? undefined : 'alert'}
        data-testid={nf ? 'public-stage-not-found' : 'public-stage-error'}
      >
        <div className="vs-pub-status__copy">
          <span className="vs-pub-status__code">{nf ? `404 · ${p.state.code}` : 'CONNECTION ERROR'}</span>
          <h1 className="vs-pub-status__title">
            {nf ? 'This stage is unavailable' : 'Unable to load this stage'}
          </h1>
          <p className="vs-pub-status__desc">
            {nf ? 'This profile does not exist or has been temporarily paused.' : p.state.message}
          </p>
        </div>
        {nf ? (
          <a
            className="vs-pub-cta"
            href="/"
            data-testid="public-stage-explore-link"
            onClick={(e) => handleSpaLinkClick(e, '/')}
          >
            Explore VibeStage →
          </a>
        ) : (
          <button type="button" className="vs-pub-cta" onClick={p.onRetry}>
            Try again
          </button>
        )}
      </section>
    </main>
  );
}

// Màn hình S5 Hồ sơ Công khai (/stages/:handle): mặc định Light #FAFAFA, Lazy WebGL Pool (<= 1), nhãn BR-031 & luồng Remix.
export function PublicStagePage({ handle, search = '', initialState }: PublicStagePageProps) {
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
      {activeState.status === 'loading' ? (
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
      ) : null}
      {activeState.status === 'ready' ? (
        <PublicStageReadyView
          profile={activeState.profile}
          search={search}
          theme={theme}
          onThemeChange={setTheme}
        />
      ) : null}
      {activeState.status === 'not_found' || activeState.status === 'error' ? (
        <PublicStageStatusCard state={activeState} onRetry={() => setReloadNonce((n) => n + 1)} />
      ) : null}
    </div>
  );
}
