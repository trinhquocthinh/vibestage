import { useMemo } from 'react';
import type { StudioEditorState } from '../../../application/orchestrateStudioActions.js';
import { useStudioEditor } from '../../../application/useStudioEditor.js';
import { createHttpStudioApiAdapter } from '../../../infrastructure/httpStudioApiAdapter.js';
import { createThreeStudioSceneAdapter } from '../../../infrastructure/threeStudioSceneAdapter.js';
import { StudioControlsPanel } from '../../components/StudioControlsPanel/StudioControlsPanel.js';
import { StudioViewport } from '../../components/StudioViewport/StudioViewport.js';
import './StudioPage.css';

function StudioHeader({
  state,
  onSelectPreset,
}: {
  readonly state: StudioEditorState;
  readonly onSelectPreset: (presetId: string) => void;
}) {
  return (
    <header className="vs-studio-header">
      <div className="vs-studio-header__identity">
        <span className="vs-studio-header__brand">VibeStage</span>
        <span className="vs-studio-header__sep" aria-hidden="true">
          /
        </span>
        <h1 className="vs-studio-header__title">{state.activePreset?.name ?? 'Studio Workbench'}</h1>
        <span className="vs-studio-badge">{(state.activePreset?.tier ?? 'free').toUpperCase()}</span>
        {state.presets.length > 0 && state.activePreset ? (
          <select
            className="vs-studio-preset-select"
            aria-label="Select scene preset"
            data-testid="studio-preset-select"
            value={state.activePreset.id}
            onChange={(event) => onSelectPreset(event.target.value)}
          >
            {state.presets.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.name}
              </option>
            ))}
          </select>
        ) : null}
      </div>
      <div className="vs-studio-header__meta">
        <span className="vs-studio-session">
          {state.sessionUser
            ? `DEV SESSION: ${state.sessionUser.email}`
            : 'DEV SESSION: AUTO-SEED ON PUBLISH'}
        </span>
        <a className="vs-studio-status-link" href="/status">
          System Status
        </a>
      </div>
    </header>
  );
}

function StudioFallbackScreen({
  state,
  onRetry,
}: {
  readonly state: StudioEditorState;
  readonly onRetry: () => void;
}) {
  if (state.status === 'loading') {
    return (
      <main className="vs-studio-state" aria-busy="true">
        <div className="vs-studio-state__card" role="status">
          <span className="vs-viewport__spinner" aria-hidden="true" />
          <p className="vs-studio-state__text">Loading active scene presets...</p>
        </div>
      </main>
    );
  }
  if (state.status === 'empty') {
    return (
      <main className="vs-studio-state">
        <section className="vs-studio-state__card vs-studio-state__card--empty">
          <h2 className="vs-studio-state__heading">No active presets available</h2>
          <p className="vs-studio-state__text">
            Run local D1 migrations to seed the default 3D Tilt Card preset, then retry.
          </p>
          <button type="button" className="vs-btn-retry" onClick={onRetry}>
            Retry Catalog Load
          </button>
        </section>
      </main>
    );
  }
  return (
    <main className="vs-studio-state">
      <section className="vs-studio-state__card vs-studio-state__card--error" role="alert">
        <h2 className="vs-studio-state__heading">Unable to load Studio catalog</h2>
        <p className="vs-studio-state__code">{state.loadError}</p>
        <button type="button" className="vs-btn-retry" onClick={onRetry}>
          Retry
        </button>
      </section>
    </main>
  );
}

export function StudioPage() {
  const apiPort = useMemo(() => createHttpStudioApiAdapter(), []);
  const scenePort = useMemo(() => createThreeStudioSceneAdapter(), []);
  const editor = useStudioEditor(apiPort);
  const { state } = editor;

  return (
    <div className="vs-studio-page" data-theme="dark">
      <StudioHeader state={state} onSelectPreset={editor.onSelectPreset} />
      {state.status === 'ready' && state.activePreset ? (
        <main className="vs-studio-workspace">
          <StudioViewport
            presetId={state.activePreset.id}
            presetName={state.activePreset.name}
            initialParams={state.validParameters}
            scenePort={scenePort}
            publishedPosterUrl={state.publishedScene?.poster?.url ?? null}
            onSceneHandleChange={editor.attachSceneHandle}
          />
          <StudioControlsPanel
            title={state.title}
            titleError={state.titleError}
            parameterGroups={state.activePreset.parameterGroups}
            draftInputs={state.draftInputs}
            fieldErrors={state.fieldErrors}
            isPublishing={state.isPublishing}
            publishError={state.publishError}
            publishedScene={state.publishedScene}
            onTitleChange={editor.onTitleChange}
            onParameterChange={editor.onParameterChange}
            onPublish={editor.onPublish}
          />
        </main>
      ) : (
        <StudioFallbackScreen state={state} onRetry={editor.onRetry} />
      )}
    </div>
  );
}
