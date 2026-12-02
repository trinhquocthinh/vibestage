import type { UserProfileDto } from '@vibestage/contracts';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { handleSpaLinkClick, navigateToAppRoute } from '@web/shared/routing/appRoute.js';
import {
  applyStageSubmitOutcome,
  computeQuotaFromPageState,
  loadStageBuilderSession,
  submitStageProfile,
  toPageStateFromLoad,
  type StageBuilderDraft,
  type StageBuilderPageState,
  type StageBuilderQuotaInfo,
  type StageBuilderReadyState,
} from '../../../application/orchestrateStageBuilder.js';
import { createHttpStageBuilderAdapter } from '../../../infrastructure/httpStageBuilderAdapter.js';
import { StageProfileForm } from '../../components/StageProfileForm/StageProfileForm.js';
import './StageBuilderPage.css';

const NAV_ITEMS = [
  ['/', 'Presets'],
  ['/studio', 'Studio'],
  ['/builder', 'Stage Builder'],
] as const;
const EMPTY_STEPS = [
  ['01', 'Pick a preset in Studio'],
  ['02', 'Arrange your Bento blocks'],
  ['03', 'Claim @handle & publish'],
] as const;

function BuilderTopBar(p: {
  readonly user: UserProfileDto | null;
  readonly quota: StageBuilderQuotaInfo | null;
  readonly onSignOut: () => void;
}) {
  const { user, quota, onSignOut } = p;
  return (
    <header className="vs-bld-bar">
      <div className="vs-stage-row">
        <a className="vs-bld-brand" href="/" onClick={(e) => handleSpaLinkClick(e, '/')}>
          <span className="vs-bld-mark" aria-hidden="true">
            VS
          </span>
          <span>VibeStage</span>
        </a>
        <nav className="vs-stage-row" aria-label="Primary navigation">
          {NAV_ITEMS.map(([path, label]) => (
            <a
              key={path}
              className={`vs-bld-link${path === '/builder' ? ' vs-bld-link--on' : ''}`}
              href={path}
              aria-current={path === '/builder' ? 'page' : undefined}
              onClick={(e) => handleSpaLinkClick(e, path)}
            >
              {label}
            </a>
          ))}
        </nav>
      </div>
      {user ? (
        <div className="vs-stage-row">
          {quota ? (
            <span className="vs-bld-pill" data-testid="builder-plan-pill">
              {user.subscriptionPlan.toUpperCase()} · {quota.activeCount}/{quota.effectiveMax} BLOCKS
            </span>
          ) : null}
          <span className="vs-stage-mono">{user.email}</span>
          <button
            type="button"
            className="vs-stage-btn vs-stage-btn--ghost"
            data-testid="builder-signout-btn"
            onClick={onSignOut}
          >
            Sign out
          </button>
        </div>
      ) : null}
    </header>
  );
}

function BlocksOrEmptySection({ ready }: { readonly ready: StageBuilderReadyState }) {
  if (ready.draft.blocks.length === 0) {
    return (
      <section className="vs-bld-empty" data-testid="stage-empty-state" aria-labelledby="stage-empty-heading">
        <div className="vs-bld-empty__col">
          <span className="vs-bld-empty__tag">FIRST-TIME STAGE SETUP</span>
          <h2 id="stage-empty-heading" className="vs-bld-h2">
            Build your interactive 3D Bento link-in-bio in 3 steps
          </h2>
          <ol className="vs-bld-steps">
            {EMPTY_STEPS.map(([num, label]) => (
              <li key={num} className="vs-bld-step">
                <span className="vs-bld-step__n">{num}</span>
                <span>{label}</span>
              </li>
            ))}
          </ol>
          <button
            type="button"
            className="vs-stage-btn vs-stage-btn--pri"
            data-testid="stage-empty-cta-btn"
            onClick={() => navigateToAppRoute('/')}
          >
            Choose a preset to create your first block →
          </button>
        </div>
        <div className="vs-bld-wf" aria-hidden="true">
          <div className="vs-bld-wf__t vs-bld-wf__w">2x1 tile</div>
          <div className="vs-bld-wf__t">1x1</div>
          <div className="vs-bld-wf__t">1x1</div>
          <div className="vs-bld-wf__t vs-bld-wf__a">+ empty slot</div>
        </div>
      </section>
    );
  }
  const titles = new Map(ready.scenes.map((s) => [s.sceneId, s.title]));
  return (
    <section className="vs-stage-card vs-bld-stack" data-testid="stage-active-blocks-summary">
      <div className="vs-bld-between">
        <h2 className="vs-bld-h2">Active Stage Blocks ({ready.draft.blocks.length})</h2>
        <span className="vs-stage-mono">Ordered Bento tiles on your public profile</span>
      </div>
      <ul className="vs-bld-list">
        {ready.draft.blocks.map((block, index) => (
          <li key={block.sceneId} className="vs-bld-item">
            <span className="vs-stage-mono">
              #{index + 1} · {block.gridSpan}
            </span>
            <span className="vs-bld-item__t">{titles.get(block.sceneId) ?? block.sceneId}</span>
            {block.targetUrl ? <span className="vs-stage-mono">{block.targetUrl}</span> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function useStageBuilderModel() {
  const port = useMemo(() => createHttpStageBuilderAdapter(), []);
  const [state, setState] = useState<StageBuilderPageState>({ kind: 'loading' });
  const [reloadNonce, setReloadNonce] = useState(0);
  useEffect(() => {
    let active = true;
    void loadStageBuilderSession(port).then((res) => {
      if (!active) return;
      if (res.status === 'unauthenticated') return navigateToAppRoute(res.redirectPath);
      const next = toPageStateFromLoad(res);
      if (next) setState(next);
    });
    return () => {
      active = false;
    };
  }, [port, reloadNonce]);
  const submit = useCallback(
    async (targetStatus: 'draft' | 'published') => {
      if (state.kind !== 'ready' || state.isSubmitting) return;
      setState({ ...state, isSubmitting: true, errors: {}, notice: null });
      const outcome = await submitStageProfile(port, state.draft, targetStatus, state.user.subscriptionPlan);
      if (!outcome.ok && outcome.redirectPath) return navigateToAppRoute(outcome.redirectPath);
      setState((prev) => applyStageSubmitOutcome(prev, outcome));
    },
    [port, state],
  );
  const onDraftChange = useCallback(
    (patch: Partial<StageBuilderDraft>) =>
      setState((p) => (p.kind === 'ready' ? { ...p, draft: { ...p.draft, ...patch }, notice: null } : p)),
    [],
  );
  const onClearFieldError = useCallback(
    (f: 'handle' | 'displayName' | 'bio') =>
      setState((p) => (p.kind === 'ready' ? { ...p, errors: { ...p.errors, [f]: undefined } } : p)),
    [],
  );
  const retry = () => {
    setState({ kind: 'loading' });
    setReloadNonce((n) => n + 1);
  };
  const signOut = () =>
    void port
      .logout()
      .catch(() => undefined)
      .finally(() => navigateToAppRoute('/login'));
  const quota = useMemo(() => computeQuotaFromPageState(state), [state]);
  return { state, quota, submit, onDraftChange, onClearFieldError, retry, signOut };
}

function StatusFallback(p: { readonly state: StageBuilderPageState; readonly onRetry: () => void }) {
  if (p.state.kind === 'loading') {
    return (
      <section className="vs-stage-card vs-bld-stack" aria-busy="true" data-testid="stage-builder-loading">
        <div className="vs-bld-sk vs-bld-sk--t" />
        <div className="vs-bld-sk" />
      </section>
    );
  }
  if (p.state.kind !== 'error') return null;
  return (
    <section className="vs-stage-alert vs-bld-between" role="alert" data-testid="stage-builder-error">
      <span>
        <strong>{p.state.code}</strong> — {p.state.message}
      </span>
      <button type="button" className="vs-stage-btn vs-stage-btn--sec" onClick={p.onRetry}>
        Retry
      </button>
    </section>
  );
}

// Màn hình S4 StageProfile Builder (/builder): điều phối phiên, biểu mẫu danh tính/công bố và Empty State 3 bước.
export function StageBuilderPage() {
  const m = useStageBuilderModel();
  const ready = m.state.kind === 'ready' && m.quota ? m.state : null;
  return (
    <div className="vs-bld-page">
      <BuilderTopBar user={ready ? ready.user : null} quota={m.quota} onSignOut={m.signOut} />
      <main className="vs-bld-main">
        <StatusFallback state={m.state} onRetry={m.retry} />
        {ready && m.quota ? (
          <>
            {ready.notice ? (
              <div className="vs-bld-ok" role="status" data-testid="stage-builder-notice">
                {ready.notice}
              </div>
            ) : null}
            {ready.errors.form ? (
              <div className="vs-stage-alert" role="alert" data-testid="stage-form-error">
                {ready.errors.form}
              </div>
            ) : null}
            <StageProfileForm
              ready={ready}
              quota={m.quota}
              onDraftChange={m.onDraftChange}
              onClearFieldError={m.onClearFieldError}
              onSubmit={(s) => void m.submit(s)}
            />
            {ready.errors.blocks ? (
              <div className="vs-stage-alert" role="alert" data-testid="stage-blocks-error">
                {ready.errors.blocks}
              </div>
            ) : null}
            <BlocksOrEmptySection ready={ready} />
          </>
        ) : null}
      </main>
    </div>
  );
}
