import type { BrowserDownloadPort, SocialExportArchivePort } from '../application/ports/socialExportPorts.js';
import { buildCarouselZip, buildSingleSlideFilename, triggerBrowserBlobDownload } from './zipArchiveCore.js';

export function createBrowserSocialExportArchiveAdapter(): SocialExportArchivePort {
  return { buildCarouselZip, buildSingleSlideFilename };
}

export function createBrowserDownloadAdapter(): BrowserDownloadPort {
  return { triggerDownload: triggerBrowserBlobDownload };
}
