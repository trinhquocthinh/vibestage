import { EN_COMMON_MESSAGES, EN_STAGE_MESSAGES, type InterfaceLocale } from '@vibestage/contracts/i18n';
import { PRODUCT_EVENT_NAME, type PublicStageViewDto } from '@vibestage/contracts/public';
import { createWebTranslator, resolveActiveWebLocale } from '@web/shared/i18n/webI18n.js';
import { handleSpaLinkClick } from '@web/shared/routing/appRoute.js';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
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
import { PublicStageLoadingSkeleton, PublicStageStatusCard } from './PublicStageStateViews.js';

const PUBLIC_STAGE_PORT = createHttpPublicStageAdapter();
const STAGE_WEBGL_PORT = createStageWebglTileAdapter();
const FOOTER_BADGE_HREF = '/?ref=footer';

const LazyReportAbuseDialog = lazy(() =>
  import('@web/features/moderation/presentation/components/ReportAbuseDialog/ReportAbuseDialog.js').then(
    (m) => ({ default: m.ReportAbuseDialog }),
  ),
);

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

function PublicStageSidebar(p: StageViewProps & { readonly onOpenReport: () => void }) {
  const tStage = createWebTranslator(EN_STAGE_MESSAGES, p.locale);
  const tCommon = createWebTranslator(EN_COMMON_MESSAGES, p.locale);
  return (
    <section className="vs-pub-side" aria-label={tStage('creatorProfileAriaLabel')}>
      <div className="vs-pub-avatar" aria-hidden="true" data-testid="public-stage-monogram">
        {buildInitialsMonogram(p.profile.displayName, p.profile.handle)}
      </div>
      <h1 className="vs-pub-name" data-testid="public-stage-name">
        {p.profile.displayName}
      </h1>
      <p className="vs-pub-handle" data-testid="public-stage-handle">
        @{p.profile.handle}
      </p>
      {p.profile.bio ? <p className="vs-pub-bio">{p.profile.bio}</p> : null}
      <div className="vs-pub-theme" role="group" aria-label={tStage('appearanceAriaLabel')}>
        <span className="vs-pub-theme__lbl">{tStage('appearanceLabel')}</span>
        <div className="vs-pub-theme__seg">
          {(['light', 'dark'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              className={`vs-pub-theme__btn${p.theme === mode ? ' vs-pub-theme__btn--on' : ''}`}
              aria-pressed={p.theme === mode}
              data-testid={`public-stage-theme-${mode}`}
              onClick={() => p.onThemeChange(mode)}
            >
              {mode === 'light' ? tStage('themeLight') : tStage('themeDark')}
            </button>
          ))}
        </div>
      </div>
      <div className="vs-pub-footer">
        {p.profile.showFooterBadge ? (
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
        <button
          type="button"
          className="vs-pub-report"
          aria-label={tStage('reportAriaLabel', { handle: p.profile.handle })}
          data-testid="public-stage-report-btn"
          onClick={p.onOpenReport}
        >
          {tStage('reportButton')}
        </button>
      </div>
    </section>
  );
}

function PublicStageReadyView(p: StageViewProps & { readonly search: string }) {
  const tStage = createWebTranslator(EN_STAGE_MESSAGES, p.locale);
  const [reportOpen, setReportOpen] = useState(false);
  const blockIds = useMemo(() => p.profile.blocks.map((b) => b.id), [p.profile.blocks]);
  const hydration = usePublicStageHydration(blockIds, STAGE_WEBGL_PORT);
  const remix = usePublicStageRemix(p.profile, p.search, PUBLIC_STAGE_PORT, p.locale);

  return (
    <main className="vs-pub-shell">
      <PublicStageSidebar {...p} onOpenReport={() => setReportOpen(true)} />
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
      {reportOpen ? (
        <Suspense fallback={null}>
          <LazyReportAbuseDialog
            isOpen
            targetHandle={p.profile.handle}
            locale={p.locale}
            onClose={() => setReportOpen(false)}
          />
        </Suspense>
      ) : null}
    </main>
  );
}

// Màn hình S5 Hồ sơ Công khai (/stages/:handle): Light #FAFAFA mặc định, WebGL Pool (<= 1), nhãn BR-031, Remix & lazy Report.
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
        <PublicStageStatusCard
          state={activeState}
          locale={locale}
          onRetry={() => setReloadNonce((n) => n + 1)}
        />
      ) : null}
    </div>
  );
}
