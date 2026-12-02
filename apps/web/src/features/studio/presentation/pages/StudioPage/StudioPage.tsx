import { PRODUCT_EVENT_NAME } from '@vibestage/contracts';
import {
  trackEvent,
  trackFirstParamChanged,
  trackPresetOpened,
  trackSocialExportCommitted,
} from '@web/shared/analytics/trackEvent.js';
import { handleSpaLinkClick } from '@web/shared/routing/appRoute.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  PresetCatalogItem,
  StudioEditorState,
  StudioParamValue,
} from '../../../application/orchestrateStudioActions.js';
import type { StudioScenePort } from '../../../application/ports/studioScenePort.js';
import {
  resolveDisplayedExportQuota,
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
  readonly sceneId?: string | null | undefined;
  readonly initialState?: StudioEditorState | undefined;
}

function StudioFallbackScreen(props: { readonly state: StudioEditorState; readonly onRetry: () => void }) {
  if (props.state.status === 'loading') {
    return (
      <main className="vs-studio-state" aria-busy="true" data-testid="studio-loading-state">
        <div className="vs-studio-state__card" role="status">
          <span className="vs-viewport__spinner" aria-hidden="true" />
          <p className="vs-studio-state__text">Loading active scene presets...</p>
        </div>
      </main>
    );
  }
  const isEmpty = props.state.status === 'empty';
  return (
    <main className="vs-studio-state">
      <section
        className={`vs-studio-state__card ${isEmpty ? 'vs-studio-state__card--empty' : 'vs-studio-state__card--error'}`}
        role={isEmpty ? undefined : 'alert'}
        data-testid={isEmpty ? 'studio-empty-state' : 'studio-error-state'}
      >
        <h2 className="vs-studio-state__heading">
          {isEmpty ? 'No active presets available' : 'Unable to load Studio catalog'}
        </h2>
        {isEmpty ? (
          <p className="vs-studio-state__text">
            No active scene presets are currently published. Retry loading the catalog or return to the preset
            gallery.
          </p>
        ) : (
          <p className="vs-studio-state__code">{props.state.loadError}</p>
        )}
        <button type="button" className="vs-btn-retry" data-testid="studio-retry-btn" onClick={props.onRetry}>
          {isEmpty ? 'Retry Catalog Load' : 'Retry'}
        </button>
        <a className="vs-studio-status-link" href="/" onClick={(e) => handleSpaLinkClick(e, '/')}>
          Back to Preset Gallery
        </a>
      </section>
    </main>
  );
}

interface StudioReadyWorkspaceProps {
  readonly editor: ReturnType<typeof useStudioEditor>;
  readonly activePreset: PresetCatalogItem;
  readonly scenePort: StudioScenePort;
  readonly isExportOpen: boolean;
  readonly exporterState: SocialExporterState;
  readonly maxDailyQuota: number;
  readonly isExporting: boolean;
  readonly onTitleChange: (nextTitle: string) => void;
  readonly onParameterChange: (paramKey: string, rawValue: StudioParamValue) => void;
  readonly onOpenExport: () => void;
  readonly onCloseExport: () => void;
  readonly onStartExport: (input: SocialExportExecutionInput) => Promise<SocialExportExecutionResult | null>;
  readonly onCancelExport: () => void;
  readonly onResetExporter: () => void;
}

function StudioReadyWorkspace(props: StudioReadyWorkspaceProps) {
  const { state, isUnpublishing, attachSceneHandle, onPublish, onUnpublishScene } = props.editor;
  return (
    <>
      <main className="vs-studio-workspace">
        <StudioViewport
          presetId={props.activePreset.id}
          presetName={props.activePreset.name}
          initialParams={state.validParameters}
          scenePort={props.scenePort}
          publishedPosterUrl={state.publishedScene?.poster?.url ?? null}
          onSceneHandleChange={attachSceneHandle}
        />
        <StudioControlsPanel
          title={state.title}
          titleError={state.titleError}
          parameterGroups={props.activePreset.parameterGroups}
          draftInputs={state.draftInputs}
          fieldErrors={state.fieldErrors}
          isPublishing={state.isPublishing}
          isUnpublishing={isUnpublishing}
          publishError={state.publishError}
          handoffNotice={state.handoffNotice}
          publishedScene={state.publishedScene}
          onTitleChange={props.onTitleChange}
          onParameterChange={props.onParameterChange}
          onOpenExport={props.onOpenExport}
          onPublish={onPublish}
          onUnpublishScene={onUnpublishScene}
        />
      </main>
      <ExportModal
        isOpen={props.isExportOpen}
        preset={props.activePreset}
        baseParameters={state.validParameters}
        exporterState={props.exporterState}
        maxDailyQuota={props.maxDailyQuota}
        isExporting={props.isExporting}
        onStartExport={props.onStartExport}
        onCancelExport={props.onCancelExport}
        onResetExporter={props.onResetExporter}
        onClose={props.onCloseExport}
      />
    </>
  );
}

function useStudioFunnelAnalytics(
  activePresetId: string | null,
  publishedSceneId: string | null,
  editor: ReturnType<typeof useStudioEditor>,
  startExport: (input: SocialExportExecutionInput) => Promise<SocialExportExecutionResult | null>,
) {
  const { onTitleChange, onParameterChange } = editor;
  const lastTrackedSceneIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (activePresetId) trackPresetOpened(activePresetId);
  }, [activePresetId]);

  useEffect(() => {
    if (publishedSceneId && activePresetId && lastTrackedSceneIdRef.current !== publishedSceneId) {
      lastTrackedSceneIdRef.current = publishedSceneId;
      trackEvent(PRODUCT_EVENT_NAME.SCENE_SAVED, { presetId: activePresetId });
    }
  }, [publishedSceneId, activePresetId]);

  const handleTitleChange = useCallback(
    (nextTitle: string) => {
      if (activePresetId) trackFirstParamChanged(activePresetId);
      onTitleChange(nextTitle);
    },
    [activePresetId, onTitleChange],
  );
  const handleParameterChange = useCallback(
    (paramKey: string, rawValue: StudioParamValue) => {
      if (activePresetId) trackFirstParamChanged(activePresetId);
      onParameterChange(paramKey, rawValue);
    },
    [activePresetId, onParameterChange],
  );
  const handleStartExport = useCallback(
    async (input: SocialExportExecutionInput) => {
      const result = await startExport(input);
      if (result?.ok) trackSocialExportCommitted(input.preset.id);
      return result;
    },
    [startExport],
  );
  return { handleTitleChange, handleParameterChange, handleStartExport };
}

export function StudioPage({ presetRef = null, sceneId = null, initialState }: StudioPageProps) {
  const apiPort = useMemo(() => createHttpStudioApiAdapter(), []);
  const scenePort = useMemo(() => createThreeStudioSceneAdapter(), []);
  const archivePort = useMemo(() => createBrowserSocialExportArchiveAdapter(), []);
  const downloadPort = useMemo(() => createBrowserDownloadAdapter(), []);
  const editor = useStudioEditor(apiPort, presetRef, initialState, sceneId);
  const exporter = useSocialExporter({
    apiPort,
    archivePort,
    downloadPort,
    getRenderer: editor.getSceneHandle,
  });
  const [isExportOpen, setIsExportOpen] = useState(false);
  const { state } = editor;
  const quota = resolveDisplayedExportQuota(state.sessionUser, exporter.state.remainingDailyQuota);
  const activePresetId = state.status === 'ready' ? (state.activePreset?.id ?? null) : null;
  const analytics = useStudioFunnelAnalytics(
    activePresetId,
    state.publishedScene?.id ?? null,
    editor,
    exporter.startExport,
  );

  return (
    <div className="vs-studio-page" data-theme="dark">
      <StudioHeader
        state={state}
        remainingQuota={quota.remaining}
        maxDailyQuota={quota.maxDaily}
        canExport={state.status === 'ready' && state.activePreset !== null}
        onSelectPreset={editor.onSelectPreset}
        onOpenExport={() => setIsExportOpen(true)}
      />
      {state.status === 'ready' && state.activePreset ? (
        <StudioReadyWorkspace
          editor={editor}
          activePreset={state.activePreset}
          scenePort={scenePort}
          isExportOpen={isExportOpen}
          exporterState={exporter.state}
          maxDailyQuota={quota.maxDaily}
          isExporting={exporter.isExporting}
          onTitleChange={analytics.handleTitleChange}
          onParameterChange={analytics.handleParameterChange}
          onOpenExport={() => setIsExportOpen(true)}
          onCloseExport={() => setIsExportOpen(false)}
          onStartExport={analytics.handleStartExport}
          onCancelExport={exporter.cancelExport}
          onResetExporter={exporter.resetExporter}
        />
      ) : (
        <StudioFallbackScreen state={state} onRetry={editor.onRetry} />
      )}
    </div>
  );
}
