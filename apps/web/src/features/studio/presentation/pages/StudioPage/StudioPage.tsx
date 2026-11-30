import { useMemo, useState } from 'react';
import type {
  PresetCatalogItem,
  StudioEditorState,
  StudioParamValue,
} from '../../../application/orchestrateStudioActions.js';
import type { MountedStudioScene, StudioScenePort } from '../../../application/ports/studioScenePort.js';
import {
  useSocialExporter,
  type SocialExporterState,
  type SocialExportExecutionInput,
  type SocialExportExecutionResult,
} from '../../../application/useSocialExporter.js';
import { useStudioEditor } from '../../../application/useStudioEditor.js';
import { createHttpStudioApiAdapter } from '../../../infrastructure/httpStudioApiAdapter.js';
import { createThreeStudioSceneAdapter } from '../../../infrastructure/threeStudioSceneAdapter.js';
import {
  createBrowserDownloadAdapter,
  createBrowserSocialExportArchiveAdapter,
} from '../../../infrastructure/zipBuilder.js';
import { ExportModal } from '../../components/ExportModal/ExportModal.js';
import { StudioControlsPanel } from '../../components/StudioControlsPanel/StudioControlsPanel.js';
import { StudioHeader } from '../../components/StudioHeader/StudioHeader.js';
import { StudioViewport } from '../../components/StudioViewport/StudioViewport.js';
import './StudioPage.css';

interface StudioPageProps {
  readonly presetRef?: string | null | undefined;
}

function StudioFallbackScreen(props: { readonly state: StudioEditorState; readonly onRetry: () => void }) {
  if (props.state.status === 'loading') {
    return (
      <main className="vs-studio-state" aria-busy="true">
        <div className="vs-studio-state__card" role="status">
          <span className="vs-viewport__spinner" aria-hidden="true" />
          <p className="vs-studio-state__text">Loading active scene presets...</p>
        </div>
      </main>
    );
  }
  if (props.state.status === 'empty') {
    return (
      <main className="vs-studio-state">
        <section className="vs-studio-state__card vs-studio-state__card--empty">
          <h2 className="vs-studio-state__heading">No active presets available</h2>
          <p className="vs-studio-state__text">
            Run local D1 migrations to seed the default 3D Tilt Card preset, then retry.
          </p>
          <button type="button" className="vs-btn-retry" onClick={props.onRetry}>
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
        <p className="vs-studio-state__code">{props.state.loadError}</p>
        <button type="button" className="vs-btn-retry" onClick={props.onRetry}>
          Retry
        </button>
      </section>
    </main>
  );
}

function StudioReadyWorkspace(props: {
  readonly state: StudioEditorState;
  readonly activePreset: PresetCatalogItem;
  readonly scenePort: StudioScenePort;
  readonly isExportOpen: boolean;
  readonly exporterState: SocialExporterState;
  readonly isExporting: boolean;
  readonly attachSceneHandle: (handle: MountedStudioScene | null) => void;
  readonly onTitleChange: (nextTitle: string) => void;
  readonly onParameterChange: (paramKey: string, rawValue: StudioParamValue) => void;
  readonly onOpenExport: () => void;
  readonly onCloseExport: () => void;
  readonly onPublish: () => void;
  readonly onStartExport: (input: SocialExportExecutionInput) => Promise<SocialExportExecutionResult | null>;
  readonly onCancelExport: () => void;
  readonly onResetExporter: () => void;
}) {
  return (
    <>
      <main className="vs-studio-workspace">
        <StudioViewport
          presetId={props.activePreset.id}
          presetName={props.activePreset.name}
          initialParams={props.state.validParameters}
          scenePort={props.scenePort}
          publishedPosterUrl={props.state.publishedScene?.poster?.url ?? null}
          onSceneHandleChange={props.attachSceneHandle}
        />
        <StudioControlsPanel
          title={props.state.title}
          titleError={props.state.titleError}
          parameterGroups={props.activePreset.parameterGroups}
          draftInputs={props.state.draftInputs}
          fieldErrors={props.state.fieldErrors}
          isPublishing={props.state.isPublishing}
          publishError={props.state.publishError}
          publishedScene={props.state.publishedScene}
          onTitleChange={props.onTitleChange}
          onParameterChange={props.onParameterChange}
          onOpenExport={props.onOpenExport}
          onPublish={props.onPublish}
        />
      </main>
      <ExportModal
        isOpen={props.isExportOpen}
        preset={props.activePreset}
        baseParameters={props.state.validParameters}
        exporterState={props.exporterState}
        isExporting={props.isExporting}
        onStartExport={props.onStartExport}
        onCancelExport={props.onCancelExport}
        onResetExporter={props.onResetExporter}
        onClose={props.onCloseExport}
      />
    </>
  );
}

export function StudioPage({ presetRef = null }: StudioPageProps) {
  const apiPort = useMemo(() => createHttpStudioApiAdapter(), []);
  const scenePort = useMemo(() => createThreeStudioSceneAdapter(), []);
  const archivePort = useMemo(() => createBrowserSocialExportArchiveAdapter(), []);
  const downloadPort = useMemo(() => createBrowserDownloadAdapter(), []);
  const editor = useStudioEditor(apiPort, presetRef);
  const exporter = useSocialExporter({
    apiPort,
    archivePort,
    downloadPort,
    getRenderer: editor.getSceneHandle,
  });
  const [isExportOpen, setIsExportOpen] = useState(false);
  const { state } = editor;

  return (
    <div className="vs-studio-page" data-theme="dark">
      <StudioHeader
        state={state}
        remainingQuota={exporter.state.remainingDailyQuota ?? 3}
        canExport={state.status === 'ready' && state.activePreset !== null}
        onSelectPreset={editor.onSelectPreset}
        onOpenExport={() => setIsExportOpen(true)}
      />
      {state.status === 'ready' && state.activePreset ? (
        <StudioReadyWorkspace
          state={state}
          activePreset={state.activePreset}
          scenePort={scenePort}
          isExportOpen={isExportOpen}
          exporterState={exporter.state}
          isExporting={exporter.isExporting}
          attachSceneHandle={editor.attachSceneHandle}
          onTitleChange={editor.onTitleChange}
          onParameterChange={editor.onParameterChange}
          onOpenExport={() => setIsExportOpen(true)}
          onCloseExport={() => setIsExportOpen(false)}
          onPublish={editor.onPublish}
          onStartExport={exporter.startExport}
          onCancelExport={exporter.cancelExport}
          onResetExporter={exporter.resetExporter}
        />
      ) : (
        <StudioFallbackScreen state={state} onRetry={editor.onRetry} />
      )}
    </div>
  );
}
