import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createInitialSocialExporterState,
  MAX_CAROUSEL_SLIDES,
  MAX_SLIDE_BODY_LENGTH,
  MIN_SOCIAL_SLIDES,
  resolveCopyParameterSlots,
  type SocialExporterState,
  type SocialSlideCopyDraft,
} from '../domain/socialExportPlan.js';
import {
  createSocialExportRunner,
  type SocialExportRunner,
  type UseSocialExporterOptions,
} from './createSocialExportRunner.js';
import type { SocialExportExecutionInput, SocialExportExecutionResult } from './orchestrateSocialExport.js';

export { resolveDisplayedExportQuota } from '../domain/studioExportQuota.js';
export {
  MAX_CAROUSEL_SLIDES,
  MAX_SLIDE_BODY_LENGTH,
  MIN_SOCIAL_SLIDES,
  resolveCopyParameterSlots,
  type SocialExporterState,
  type SocialExportExecutionInput,
  type SocialExportExecutionResult,
  type SocialSlideCopyDraft,
};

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
