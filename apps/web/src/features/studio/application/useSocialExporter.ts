import { useCallback, useEffect, useRef, useState } from 'react';
import {
  applySocialExportAuthorizing,
  applySocialExportCommitting,
  applySocialExportError,
  applySocialExportPackaging,
  applySocialExportRendering,
  applySocialExportReset,
  applySocialExportSuccess,
  buildSocialExportPlan,
  createInitialSocialExporterState,
  MAX_CAROUSEL_SLIDES,
  MAX_SLIDE_BODY_LENGTH,
  MIN_SOCIAL_SLIDES,
  resolveCopyParameterSlots,
  type BuildSocialExportPlanInput,
  type BuildSocialExportPlanResult,
  type CopyParameterSlot,
  type PlannedSocialSlide,
  type ResolvedCopyParameterSlots,
  type SocialExporterState,
  type SocialExporterStatus,
  type SocialExportKind,
  type SocialExportMimeType,
  type SocialExportPlan,
  type SocialSlideCopyDraft,
} from '../domain/socialExportPlan.js';
import {
  executeSocialExportFlow,
  type SocialExportDependencies,
  type SocialExportExecutionInput,
  type SocialExportExecutionResult,
  type SocialExportProgressEvent,
} from './orchestrateSocialExport.js';
import type {
  BrowserDownloadPort,
  BuildCarouselZipInput,
  BuiltCarouselZip,
  CarouselZipSlideAsset,
  SocialExportApiPort,
  SocialExportArchivePort,
  SocialSlideRendererPort,
} from './ports/socialExportPorts.js';
import type { MountedStudioScene } from './ports/studioScenePort.js';

export {
  buildSocialExportPlan,
  executeSocialExportFlow,
  MAX_CAROUSEL_SLIDES,
  MAX_SLIDE_BODY_LENGTH,
  MIN_SOCIAL_SLIDES,
  resolveCopyParameterSlots,
  type BrowserDownloadPort,
  type BuildCarouselZipInput,
  type BuildSocialExportPlanInput,
  type BuildSocialExportPlanResult,
  type BuiltCarouselZip,
  type CarouselZipSlideAsset,
  type CopyParameterSlot,
  type PlannedSocialSlide,
  type ResolvedCopyParameterSlots,
  type SocialExportApiPort,
  type SocialExportArchivePort,
  type SocialExportDependencies,
  type SocialExporterState,
  type SocialExporterStatus,
  type SocialExportExecutionInput,
  type SocialExportExecutionResult,
  type SocialExportKind,
  type SocialExportMimeType,
  type SocialExportPlan,
  type SocialExportProgressEvent,
  type SocialSlideCopyDraft,
  type SocialSlideRendererPort,
};

export interface UseSocialExporterOptions {
  readonly apiPort: SocialExportApiPort;
  readonly archivePort: SocialExportArchivePort;
  readonly downloadPort: BrowserDownloadPort;
  readonly getRenderer: () => SocialSlideRendererPort | MountedStudioScene | null;
}

export interface SocialExportRunner {
  startExport(input: SocialExportExecutionInput): Promise<SocialExportExecutionResult | null>;
  cancelExport(): void;
  resetExporter(): void;
  dispose(): void;
}

type StateUpdater = (updater: (prev: SocialExporterState) => SocialExporterState) => void;

function resolveSlideRenderer(
  candidate: SocialSlideRendererPort | MountedStudioScene | null,
): SocialSlideRendererPort | null {
  if (!candidate || typeof candidate.renderSocialSlide !== 'function') return null;
  const renderSocialSlide = candidate.renderSocialSlide.bind(candidate);
  return { renderSocialSlide };
}

function applyProgressEvent(
  prev: SocialExporterState,
  event: SocialExportProgressEvent,
): SocialExporterState {
  switch (event.phase) {
    case 'authorizing':
      return applySocialExportAuthorizing(prev, event.totalSlides);
    case 'rendering':
      return applySocialExportRendering(
        prev,
        event.currentSlide,
        event.totalSlides,
        event.remainingDailyQuota,
      );
    case 'packaging':
      return applySocialExportPackaging(prev);
    case 'committing':
      return applySocialExportCommitting(prev);
  }
}

// Bộ điều khiển khóa in-flight và vòng đời AbortController tách khỏi React để dễ kiểm thử đơn vị.
export function createSocialExportRunner(
  options: UseSocialExporterOptions,
  updateState: StateUpdater,
): SocialExportRunner {
  let inFlight = false;
  let disposed = false;
  let activeController: AbortController | null = null;

  const safeUpdate: StateUpdater = (updater) => {
    if (!disposed) updateState(updater);
  };

  return {
    async startExport(input: SocialExportExecutionInput): Promise<SocialExportExecutionResult | null> {
      if (inFlight || disposed) return null;
      inFlight = true;
      const controller = new AbortController();
      activeController = controller;

      try {
        const result = await executeSocialExportFlow(input, {
          apiPort: options.apiPort,
          renderer: resolveSlideRenderer(options.getRenderer()),
          archivePort: options.archivePort,
          downloadPort: options.downloadPort,
          signal: controller.signal,
          onProgress: (event) => safeUpdate((prev) => applyProgressEvent(prev, event)),
        });
        safeUpdate((prev) => {
          if (result.ok) return applySocialExportSuccess(prev, result.filename, result.remainingDailyQuota);
          if (result.aborted) return applySocialExportReset(prev);
          return applySocialExportError(prev, result.errorCode, result.errorMessage);
        });
        return result;
      } finally {
        inFlight = false;
        if (activeController === controller) activeController = null;
      }
    },

    cancelExport() {
      activeController?.abort();
    },

    resetExporter() {
      if (!inFlight) safeUpdate(applySocialExportReset);
    },

    dispose() {
      disposed = true;
      activeController?.abort();
      activeController = null;
    },
  };
}

export function useSocialExporter(options: UseSocialExporterOptions) {
  const [state, setState] = useState<SocialExporterState>(createInitialSocialExporterState);
  const optionsRef = useRef(options);
  const runnerRef = useRef<SocialExportRunner | null>(null);

  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  const getOrCreateRunner = useCallback((): SocialExportRunner => {
    if (!runnerRef.current) {
      runnerRef.current = createSocialExportRunner(
        {
          apiPort: {
            authorizeSocialExport: (input) => optionsRef.current.apiPort.authorizeSocialExport(input),
            commitSocialExport: (input) => optionsRef.current.apiPort.commitSocialExport(input),
          },
          archivePort: {
            buildCarouselZip: (input) => optionsRef.current.archivePort.buildCarouselZip(input),
            buildSingleSlideFilename: (slug, ratio, mime) =>
              optionsRef.current.archivePort.buildSingleSlideFilename(slug, ratio, mime),
          },
          downloadPort: {
            triggerDownload: (blob, filename) =>
              optionsRef.current.downloadPort.triggerDownload(blob, filename),
          },
          getRenderer: () => optionsRef.current.getRenderer(),
        },
        setState,
      );
    }
    return runnerRef.current;
  }, []);

  useEffect(() => {
    return () => {
      runnerRef.current?.dispose();
      runnerRef.current = null;
    };
  }, []);

  const startExport = useCallback(
    (input: SocialExportExecutionInput) => getOrCreateRunner().startExport(input),
    [getOrCreateRunner],
  );
  const cancelExport = useCallback(() => runnerRef.current?.cancelExport(), []);
  const resetExporter = useCallback(() => runnerRef.current?.resetExporter(), []);

  const isExporting =
    state.status === 'authorizing' ||
    state.status === 'rendering' ||
    state.status === 'packaging' ||
    state.status === 'committing';

  return { state, isExporting, startExport, cancelExport, resetExporter };
}
