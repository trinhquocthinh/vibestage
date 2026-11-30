import type {
  AuthorizeSocialExportBodyDto,
  AuthorizeSocialExportResponseDto,
  CommitSocialExportBodyDto,
  CommitSocialExportResponseDto,
  SocialAspectRatio,
} from '@vibestage/contracts';
import type { RenderedStudioSocialSlide, RenderStudioSocialSlideInput } from './studioScenePort.js';

export interface SocialExportApiPort {
  authorizeSocialExport(input: AuthorizeSocialExportBodyDto): Promise<AuthorizeSocialExportResponseDto>;
  commitSocialExport(input: CommitSocialExportBodyDto): Promise<CommitSocialExportResponseDto>;
}

export interface SocialSlideRendererPort {
  renderSocialSlide(input: RenderStudioSocialSlideInput): Promise<RenderedStudioSocialSlide>;
}

export interface CarouselZipSlideAsset {
  readonly blob: Blob;
  readonly mimeType?: 'image/png' | 'image/webp' | undefined;
}

export interface BuildCarouselZipInput {
  readonly slug: string;
  readonly aspectRatio: SocialAspectRatio;
  readonly slides: readonly CarouselZipSlideAsset[];
}

export interface BuiltCarouselZip {
  readonly blob: Blob;
  readonly filename: string;
  readonly entryNames: readonly string[];
  readonly byteLength: number;
}

export interface SocialExportArchivePort {
  buildCarouselZip(input: BuildCarouselZipInput): Promise<BuiltCarouselZip>;
  buildSingleSlideFilename(
    slug: string,
    aspectRatio: SocialAspectRatio,
    mimeType?: 'image/png' | 'image/webp',
  ): string;
}

export interface BrowserDownloadPort {
  triggerDownload(blob: Blob, filename: string): void;
}
