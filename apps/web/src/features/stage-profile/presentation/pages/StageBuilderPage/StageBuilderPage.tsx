import { useEffect, useState } from 'react';
import { handleSpaLinkClick, navigateToAppRoute } from '@web/shared/routing/appRoute.js';
import { useMyScenes } from '../../../../studio/application/useMyScenes.js';
import { createHttpStudioApiAdapter } from '../../../../studio/infrastructure/httpStudioApiAdapter.js';
import * as stageOrch from '../../../application/orchestrateStageBuilder.js';
import { applyStageBlockAction } from '../../../application/stageBuilderBlockActions.js';
import { createHttpStageBuilderAdapter } from '../../../infrastructure/httpStageBuilderAdapter.js';
import { BentoBlockGrid } from '../../components/BentoBlockGrid/BentoBlockGrid.js';
import { MyScenesRail } from '../../components/MyScenesRail/MyScenesRail.js';
import { ScenePickerModal } from '../../components/ScenePickerModal/ScenePickerModal.js';
import { StageProfileForm } from '../../components/StageProfileForm/StageProfileForm.js';
import './StageBuilderPage.css';

const STAGE_PORT = createHttpStageBuilderAdapter();
const STUDIO_PORT = createHttpStudioApiAdapter();
const EMPTY_SCENES = [] as const;
const NAV = [
  ['/', 'Presets'],
  ['/studio', 'Studio'],
  ['/builder', 'Stage Builder'],
] as const;
const STEPS = ['Pick a preset in Studio', 'Arrange your Bento blocks', 'Claim @handle & publish'] as const;
const DRAFT_BLOCK_ERR =
  'ERR_INVALID_SCENE_PARAMETER — Remove or re-publish draft/hidden scene blocks before saving your stage.';
function useStageBuilderModel() {
  const [state, setState] = useState<stageOrch.StageBuilderPageState>({ kind: 'loading' });
  const [nonce, setNonce] = useState(0);
  const myScenes = useMyScenes(state.kind === 'ready' ? state.scenes : EMPTY_SCENES, STUDIO_PORT);
  useEffect(() => {
    let active = true;
    void stageOrch.loadStageBuilderSession(STAGE_PORT).then((res) => {
      if (!active) return;
      if (res.status === 'unauthenticated') return navigateToAppRoute(res.redirectPath);
      const next = stageOrch.toPageStateFromLoad(res);
      if (next) setState(next);
    });
    return () => {
      active = false;
    };
  }, [nonce]);
  const patchReady = (fn: (prev: stageOrch.StageBuilderReadyState) => stageOrch.StageBuilderPageState) =>
    setState((p) => (p.kind === 'ready' ? fn(p) : p));
  const submit = async (target: 'draft' | 'published') => {
    if (state.kind !== 'ready' || state.isSubmitting) return;
    const hasNonPub = state.draft.blocks.some(
      (b) => myScenes.scenes.find((s) => s.sceneId === b.sceneId)?.status !== 'published',
    );
    if (hasNonPub)
      return setState({ ...state, notice: null, errors: { ...state.errors, blocks: DRAFT_BLOCK_ERR } });
    setState({ ...state, isSubmitting: true, errors: {}, notice: null });
    const out = await stageOrch.submitStageProfile(
      STAGE_PORT,
      state.draft,
      target,
      state.user.subscriptionPlan,
      myScenes.scenes,
      Boolean(state.profile?.ogPosterR2Key),
    );
    if (!out.ok && out.redirectPath) return navigateToAppRoute(out.redirectPath);
    setState((prev) => stageOrch.applyStageSubmitOutcome(prev, out));
  };
  const retry = () => {
    setState({ kind: 'loading' });
    setNonce((n) => n + 1);
  };
  const signOut = () =>
    void STAGE_PORT.logout()
      .catch(() => undefined)
      .finally(() => navigateToAppRoute('/login'));
  const quota = stageOrch.computeQuotaFromPageState(state);
  const ready = state.kind === 'ready' && quota ? state : null;
  return { state, ready, quota, myScenes, submit, patchReady, retry, signOut };
}
type BuilderModel = ReturnType<typeof useStageBuilderModel>;
type ReadyCtx = {
  readonly m: BuilderModel;
  readonly ready: stageOrch.StageBuilderReadyState;
  readonly quota: stageOrch.StageBuilderQuotaInfo;
};
function BuilderTopBar({ m }: { readonly m: BuilderModel }) {
  const user = m.ready?.user;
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
          {NAV.map(([path, label]) => (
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
      {user && m.quota && (
        <div className="vs-stage-row">
          <span className="vs-bld-pill" data-testid="builder-plan-pill">
            {user.subscriptionPlan.toUpperCase()} · {m.quota.activeCount}/{m.quota.effectiveMax} BLOCKS
          </span>
          <span className="vs-stage-mono">{user.email}</span>
          <button
            type="button"
            className="vs-stage-btn vs-stage-btn--ghost"
            data-testid="builder-signout-btn"
            onClick={m.signOut}
          >
            Sign out
          </button>
        </div>
      )}
    </header>
  );
}
function EmptyStageCard() {
  return (
    <section className="vs-bld-empty" data-testid="stage-empty-state" aria-labelledby="stage-empty-heading">
      <div className="vs-bld-empty__col">
        <span className="vs-bld-empty__tag">FIRST-TIME STAGE SETUP</span>
        <h2 id="stage-empty-heading" className="vs-bld-h2">
          Build your interactive 3D Bento link-in-bio in 3 steps
        </h2>
        <ol className="vs-bld-steps">
          {STEPS.map((label, i) => (
            <li key={label} className="vs-bld-step">
              <span className="vs-bld-step__n">0{i + 1}</span>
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
function BuilderWorkspace({ m, ready, quota }: ReadyCtx) {
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const shared = { ready, scenes: m.myScenes.scenes, quota };
  const onAction = (a: Parameters<typeof applyStageBlockAction>[1]) =>
    m.patchReady((prev) => applyStageBlockAction(prev, a));
  const onUnpublish = (sceneId: string) =>
    void m.myScenes.unpublishScene(sceneId).then((res) => {
      if (!res.ok && res.redirectPath) return navigateToAppRoute(res.redirectPath);
      if (res.ok)
        m.patchReady((prev) => ({ ...prev, notice: 'Scene reverted to draft and hidden on public stage.' }));
    });
  return (
    <>
      <div className="vs-bld-ws">
        {ready.draft.blocks.length === 0 ? (
          <EmptyStageCard />
        ) : (
          <BentoBlockGrid {...shared} onAction={onAction} onOpenScenePicker={() => setIsPickerOpen(true)} />
        )}
        <MyScenesRail
          {...shared}
          pendingSceneId={m.myScenes.pendingSceneId}
          sceneActionError={m.myScenes.sceneActionError}
          onAction={onAction}
          onUnpublishScene={onUnpublish}
        />
      </div>
      <ScenePickerModal
        {...shared}
        isOpen={isPickerOpen}
        onSelectScene={(id) => onAction({ kind: 'add', sceneId: id, effectiveMax: quota.effectiveMax })}
        onClose={() => setIsPickerOpen(false)}
      />
    </>
  );
}
function BuilderReadyView({ m, ready, quota }: ReadyCtx) {
  const show = (msg: string | null | undefined, cls: string, tid: string) =>
    msg ? (
      <div className={cls} role={cls === 'vs-bld-ok' ? 'status' : 'alert'} data-testid={tid}>
        {msg}
      </div>
    ) : null;
  return (
    <>
      {show(ready.notice, 'vs-bld-ok', 'stage-builder-notice')}
      {show(ready.errors.form, 'vs-stage-alert', 'stage-form-error')}
      <StageProfileForm
        ready={ready}
        quota={quota}
        onDraftChange={(patch) =>
          m.patchReady((p) => ({ ...p, draft: { ...p.draft, ...patch }, notice: null }))
        }
        onClearFieldError={(f) => m.patchReady((p) => ({ ...p, errors: { ...p.errors, [f]: undefined } }))}
        onSubmit={(s) => void m.submit(s)}
      />
      {show(ready.errors.blocks, 'vs-stage-alert', 'stage-blocks-error')}
      <BuilderWorkspace m={m} ready={ready} quota={quota} />
    </>
  );
}
// Màn hình S4 StageProfile Builder (/builder): phiên, biểu mẫu hồ sơ, lưới Bento, ScenePickerModal & My Scenes.
export function StageBuilderPage() {
  const m = useStageBuilderModel();
  return (
    <div className="vs-bld-page">
      <BuilderTopBar m={m} />
      <main className="vs-bld-main">
        {m.state.kind === 'loading' && (
          <section
            className="vs-stage-card vs-bld-stack"
            aria-busy="true"
            data-testid="stage-builder-loading"
          >
            <div className="vs-bld-sk vs-bld-sk--t" />
            <div className="vs-bld-sk" />
          </section>
        )}
        {m.state.kind === 'error' && (
          <section className="vs-stage-alert vs-bld-between" role="alert" data-testid="stage-builder-error">
            <span>
              <strong>{m.state.code}</strong> — {m.state.message}
            </span>
            <button type="button" className="vs-stage-btn vs-stage-btn--sec" onClick={m.retry}>
              Retry
            </button>
          </section>
        )}
        {m.ready && m.quota && <BuilderReadyView m={m} ready={m.ready} quota={m.quota} />}
      </main>
    </div>
  );
}
