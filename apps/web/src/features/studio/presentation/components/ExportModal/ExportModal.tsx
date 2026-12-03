import { PRODUCT_EVENT_NAME } from '@vibestage/contracts';
import { trackEvent } from '@web/shared/analytics/trackEvent.js';
import { useEffect, useRef, type RefObject } from 'react';
import type { PresetCatalogItem, StudioParamValue } from '../../../application/orchestrateStudioActions.js';
import type {
  SocialExporterState,
  SocialExportExecutionInput,
  SocialExportExecutionResult,
} from '../../../application/useSocialExporter.js';
import {
  ExportErrorAlert,
  ExportModalFooter,
  ExportModalHeader,
  ExportModalTabs,
  resolveProgressInfo,
  WebCodeComingSoonPanel,
  type ExportModalTab,
} from './ExportModalChrome.js';
import { ExportCarouselSlidesSection, ExportPreviewPanel } from './ExportSlideListAndPreview.js';
import { ExportSocialKitSettings, type ExportMode } from './ExportSocialKitSettings.js';
import { useExportModalDraft, type ExportModalDraft } from './useExportModalDraft.js';
import './ExportModal.css';
import './ExportModalControls.css';
import './ExportSlidePreview.css';

interface ExportModalProps {
  readonly isOpen: boolean;
  readonly preset: PresetCatalogItem;
  readonly baseParameters: Readonly<Record<string, StudioParamValue>>;
  readonly exporterState: SocialExporterState;
  readonly maxDailyQuota?: number | undefined;
  readonly isExporting: boolean;
  readonly initialTab?: ExportModalTab | undefined;
  readonly initialMode?: ExportMode | undefined;
  readonly onStartExport: (input: SocialExportExecutionInput) => Promise<SocialExportExecutionResult | null>;
  readonly onCancelExport: () => void;
  readonly onResetExporter: () => void;
  readonly onClose: () => void;
}

const SUPPORTS_NATIVE_MODAL =
  typeof HTMLDialogElement !== 'undefined' && typeof HTMLDialogElement.prototype.showModal === 'function';

interface ExportSocialKitBodyProps {
  readonly presetId: string;
  readonly presetName: string;
  readonly exporterState: SocialExporterState;
  readonly isExporting: boolean;
  readonly draft: ExportModalDraft;
}

function ExportSocialKitBody(props: ExportSocialKitBodyProps) {
  const { draft, exporterState, isExporting, presetId, presetName } = props;
  const handleJoinProWaitlist = () => {
    draft.setWaitlistJoined(true);
    trackEvent(PRODUCT_EVENT_NAME.PRO_INTENT_CLICKED, { presetId });
  };
  return (
    <div
      id="vs-export-panel-social"
      className="vs-export-social-grid"
      role="tabpanel"
      aria-labelledby="vs-export-tab-social"
    >
      <div className="vs-export-col-left">
        <ExportSocialKitSettings
          mode={draft.mode}
          aspectRatio={draft.aspectRatio}
          disabled={isExporting}
          proNotice={draft.proNotice}
          waitlistJoined={draft.waitlistJoined}
          onModeChange={draft.setMode}
          onAspectRatioChange={draft.setAspectRatio}
          onLockedFeatureClick={draft.setProNotice}
          onJoinProWaitlist={handleJoinProWaitlist}
        />
        {draft.mode === 'carousel' ? (
          <ExportCarouselSlidesSection
            slides={draft.slides}
            activeSlideIndex={draft.activeSlideIndex}
            disabled={isExporting}
            onSelectSlide={draft.setActiveSlideIndex}
            onUpdateSlide={draft.updateSlide}
            onAddSlide={draft.addSlide}
            onRemoveSlide={draft.removeSlide}
          />
        ) : null}
        <ExportErrorAlert
          state={exporterState}
          waitlistJoined={draft.waitlistJoined}
          onJoinProWaitlist={handleJoinProWaitlist}
        />
        {exporterState.status === 'succeeded' && exporterState.lastExportFilename ? (
          <p className="vs-export-success" role="status" data-testid="export-success-banner">
            Downloaded <strong>{exporterState.lastExportFilename}</strong>.
          </p>
        ) : null}
      </div>
      <div className="vs-export-col-right">
        <ExportPreviewPanel
          mode={draft.mode}
          aspectRatio={draft.aspectRatio}
          presetName={presetName}
          slides={draft.slides}
          activeSlideIndex={draft.activeSlideIndex}
        />
      </div>
    </div>
  );
}

function useNativeDialogLifecycle(dialogRef: RefObject<HTMLDialogElement | null>) {
  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    if (dialog && typeof dialog.showModal === 'function' && !dialog.open) dialog.showModal();
    dialog?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    return () => {
      if (dialog && dialog.open && typeof dialog.close === 'function') dialog.close();
      previousFocus?.focus();
    };
  }, [dialogRef]);
}

function ExportModalPanel(props: {
  readonly presetId: string;
  readonly presetName: string;
  readonly exporterState: SocialExporterState;
  readonly maxDailyQuota?: number | undefined;
  readonly isExporting: boolean;
  readonly draft: ExportModalDraft;
  readonly onClose: () => void;
  readonly onCancelExport: () => void;
  readonly onSubmit: () => void;
}) {
  const { draft, exporterState, isExporting, presetId, presetName } = props;
  const progress = resolveProgressInfo(exporterState);
  const maxDaily = props.maxDailyQuota ?? 3;
  return (
    <div className="vs-export-modal__panel">
      <ExportModalHeader
        presetName={presetName}
        remainingQuota={exporterState.remainingDailyQuota ?? maxDaily}
        maxDailyQuota={maxDaily}
        isExporting={isExporting}
        onClose={props.onClose}
      />
      <ExportModalTabs activeTab={draft.activeTab} isBusy={isExporting} onSelectTab={draft.setActiveTab} />
      <div className="vs-export-body">
        {draft.activeTab === 'web_code' ? (
          <WebCodeComingSoonPanel onBackToSocial={() => draft.setActiveTab('social')} />
        ) : (
          <ExportSocialKitBody
            presetId={presetId}
            presetName={presetName}
            exporterState={exporterState}
            isExporting={isExporting}
            draft={draft}
          />
        )}
      </div>
      {draft.activeTab === 'social' ? (
        <ExportModalFooter
          percent={progress.percent}
          label={progress.label}
          isExporting={isExporting}
          isSubmitDisabled={isExporting || (draft.mode === 'carousel' && draft.slides.length < 2)}
          submitLabel={draft.mode === 'carousel' ? 'Export Carousel ZIP' : 'Export PNG'}
          onCancel={isExporting ? props.onCancelExport : props.onClose}
          onSubmit={props.onSubmit}
        />
      ) : null}
    </div>
  );
}

function ExportModalDialog(props: Omit<ExportModalProps, 'isOpen'>) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const draft = useExportModalDraft(
    props.preset,
    props.baseParameters,
    props.initialTab ?? 'social',
    props.initialMode ?? 'single',
  );
  useNativeDialogLifecycle(dialogRef);

  const handleClose = () => {
    if (props.isExporting) return;
    props.onResetExporter();
    props.onClose();
  };
  const handleSubmit = () => {
    const activeSlides = draft.mode === 'single' ? [draft.slides[0] ?? draft.initialSlide] : draft.slides;
    void props.onStartExport({
      preset: props.preset,
      aspectRatio: draft.aspectRatio,
      scale: '1x',
      baseParameters: props.baseParameters,
      slides: activeSlides,
      signature: { mode: 'platform_badge' },
      mimeType: 'image/png',
    });
  };

  return (
    <dialog
      ref={dialogRef}
      className="vs-export-dialog"
      aria-labelledby="vs-export-modal-title"
      data-testid="export-modal"
      open={SUPPORTS_NATIVE_MODAL ? undefined : true}
      onCancel={(e) => {
        e.preventDefault();
        handleClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <ExportModalPanel
        presetId={props.preset.id}
        presetName={props.preset.name}
        exporterState={props.exporterState}
        maxDailyQuota={props.maxDailyQuota}
        isExporting={props.isExporting}
        draft={draft}
        onClose={handleClose}
        onCancelExport={props.onCancelExport}
        onSubmit={handleSubmit}
      />
    </dialog>
  );
}

export function ExportModal({ isOpen, ...rest }: ExportModalProps) {
  if (!isOpen) return null;
  return <ExportModalDialog key={rest.preset.id} {...rest} />;
}
