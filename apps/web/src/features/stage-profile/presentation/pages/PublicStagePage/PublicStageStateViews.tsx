import { EN_COMMON_MESSAGES, EN_STAGE_MESSAGES, type InterfaceLocale } from '@vibestage/contracts/i18n';
import { createWebTranslator } from '@web/shared/i18n/webI18n.js';
import { handleSpaLinkClick } from '@web/shared/routing/appRoute.js';
import type { PublicStageLoadState } from '../../../application/orchestratePublicStage.js';

const SKELETON_SIDE_MODS = ['--av', '--h1', '', '--bio'] as const;
const SKELETON_TILE_SPANS = ['2x1', '1x1', '1x1'] as const;

export function PublicStageStatusCard(p: {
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

export function PublicStageLoadingSkeleton({ label }: { readonly label: string }) {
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
