import { EN_COMMON_MESSAGES, EN_STAGE_MESSAGES, type InterfaceLocale } from '@vibestage/contracts/i18n';
import { PRODUCT_EVENT_NAME, type PublicStageViewDto } from '@vibestage/contracts/public';
import { createWebTranslator, resolveActiveWebLocale } from '@web/shared/i18n/webI18n.js';
import { handleSpaLinkClick } from '@web/shared/routing/appRoute.js';
import { useEffect, useMemo, useRef, useState } from 'react';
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

const SKELETON_SIDE_MODS = ['--av', '--h1', '', '--bio'] as const;
const SKELETON_TILE_SPANS = ['2x1', '1x1', '1x1'] as const;

type StageTheme = 'light' | 'dark';

interface StageViewProps {
  readonly profile: PublicStageViewDto;
  readonly theme: StageTheme;
  readonly locale: InterfaceLocale;
  readonly onThemeChange: (next: StageTheme) => void;
}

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

function PublicStageSidebar({ profile, theme, locale, onThemeChange }: StageViewProps) {
  const tStage = createWebTranslator(EN_STAGE_MESSAGES, locale);
  const tCommon = createWebTranslator(EN_COMMON_MESSAGES, locale);

  return (
    <section className="vs-pub-side" aria-label={tStage('creatorProfileAriaLabel')}>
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
      <div className="vs-pub-theme" role="group" aria-label={tStage('appearanceAriaLabel')}>
        <span className="vs-pub-theme__lbl">{tStage('appearanceLabel')}</span>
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
              {mode === 'light' ? tStage('themeLight') : tStage('themeDark')}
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
          <span>{tCommon('madeWithVibeStage')}</span>
        </a>
      ) : null}
    </section>
  );
}

function PublicStageReadyView(p: StageViewProps & { readonly search: string }) {
  const tStage = createWebTranslator(EN_STAGE_MESSAGES, p.locale);
  const blockIds = useMemo(() => p.profile.blocks.map((b) => b.id), [p.profile.blocks]);
  const hydration = usePublicStageHydration(blockIds, STAGE_WEBGL_PORT);
  const remix = usePublicStageRemix(p.profile, p.search, PUBLIC_STAGE_PORT, p.locale);

  return (
    <main className="vs-pub-shell">
      <PublicStageSidebar {...p} />
      <section
        className="vs-pub-grid"
        aria-label={tStage('showcaseAriaLabel')}
        data-testid="public-stage-grid"
      >
        {p.profile.blocks.map((block, index) => (
          <LazySceneTile
            key={block.id}
            block={block}
            isHero={index === 0}
            isActive={hydration.activeBlockId === block.id}
            prefersReducedMotion={hydration.prefersReducedMotion}
            webglPort={STAGE_WEBGL_PORT}
            locale={p.locale}
            onTileRef={hydration.registerTileRef}
            onPrefer={hydration.preferBlock}
            onContextLost={hydration.markContextLost}
            onRemix={remix.handleRemixBlock}
            isRemixing={remix.remixingSceneId === block.sceneId}
            remixDisabled={remix.remixingSceneId !== null}
            remixError={remix.remixErrors[block.sceneId] ?? null}
          />
        ))}
      </section>
    </main>
  );
}

function PublicStageStatusCard(p: {
  readonly state: Extract<PublicStageLoadState, { readonly status: 'not_found' | 'error' }>;
  readonly locale: InterfaceLocale;
  readonly onRetry: () => void;
}) {
  const tStage = createWebTranslator(EN_STAGE_MESSAGES, p.locale);
  const tCommon = createWebTranslator(EN_COMMON_MESSAGES, p.locale);
  const nf = p.state.status === 'not_found';
  return (
    <main className="vs-pub-center">
      <section
        className="vs-pub-status"
        role={nf ? undefined : 'alert'}
        data-testid={nf ? 'public-stage-not-found' : 'public-stage-error'}
      >
        <div className="vs-pub-status__copy">
          <span className="vs-pub-status__code">
            {nf ? tStage('stageUnavailableCode', { code: p.state.code }) : tStage('connectionErrorBadge')}
          </span>
          <h1 className="vs-pub-status__title">
            {nf ? tStage('stageUnavailableTitle') : tStage('loadErrorTitle')}
          </h1>
          <p className="vs-pub-status__desc">
            {nf ? tStage('stageUnavailableDescription') : p.state.message}
          </p>
        </div>
        {nf ? (
          <a
            className="vs-pub-cta"
            href="/"
            data-testid="public-stage-explore-link"
            onClick={(e) => handleSpaLinkClick(e, '/')}
          >
            {tStage('exploreVibeStageCta')}
          </a>
        ) : (
          <button type="button" className="vs-pub-cta" onClick={p.onRetry}>
            {tCommon('tryAgain')}
          </button>
        )}
      </section>
    </main>
  );
}

function PublicStageLoadingSkeleton({ label }: { readonly label: string }) {
  return (
    <main className="vs-pub-shell" aria-busy="true" data-testid="public-stage-loading">
      <div className="vs-pub-side" aria-hidden="true">
        {SKELETON_SIDE_MODS.map((m) => (
          <div key={m || 'base'} className={`vs-pub-sk${m ? ` vs-pub-sk${m}` : ''}`} />
        ))}
      </div>
      <section className="vs-pub-grid" aria-label={label}>
        {SKELETON_TILE_SPANS.map((span, i) => (
          <div key={`${span}-${i}`} className={`vs-pub-sk vs-pub-tile vs-pub-tile--${span}`} />
        ))}
      </section>
    </main>
  );
}

// Màn hình S5 Hồ sơ Công khai (/stages/:handle): mặc định Light #FAFAFA, Lazy WebGL Pool (<= 1), nhãn BR-031 & luồng Remix.
export function PublicStagePage({ handle, search = '', initialState }: PublicStagePageProps) {
  const locale = resolveActiveWebLocale(search);
  const localeRef = useRef(locale);
  const tStage = createWebTranslator(EN_STAGE_MESSAGES, locale);
  const [theme, setTheme] = useState<StageTheme>('light');
  const [reloadNonce, setReloadNonce] = useState(0);
  const requestKey = `${handle}:${reloadNonce}`;
  const [loaded, setLoaded] = useState<{ readonly forKey: string; readonly state: PublicStageLoadState }>(
    () => ({ forKey: requestKey, state: initialState ?? { status: 'loading' } }),
  );
  const activeState: PublicStageLoadState =
    loaded.forKey === requestKey ? loaded.state : { status: 'loading' };

  useEffect(() => {
    localeRef.current = locale;
  }, [locale]);

  useEffect(() => {
    if (initialState && reloadNonce === 0) return;
    let active = true;
    void loadPublicStageProfile(handle, PUBLIC_STAGE_PORT, localeRef.current).then((next) => {
      if (active) setLoaded({ forKey: requestKey, state: next });
    });
    return () => {
      active = false;
    };
  }, [handle, initialState, reloadNonce, requestKey]);

  const retry = () => setReloadNonce((n) => n + 1);

  return (
    <div className="vs-pub-page" data-theme={theme} data-testid="public-stage-page">
      {activeState.status === 'loading' ? (
        <PublicStageLoadingSkeleton label={tStage('loadingBlocksAriaLabel')} />
      ) : null}
      {activeState.status === 'ready' ? (
        <PublicStageReadyView
          profile={activeState.profile}
          search={search}
          theme={theme}
          locale={locale}
          onThemeChange={setTheme}
        />
      ) : null}
      {activeState.status === 'not_found' || activeState.status === 'error' ? (
        <PublicStageStatusCard state={activeState} locale={locale} onRetry={retry} />
      ) : null}
    </div>
  );
}
