import type {
  AuthorizeSocialExportBodyDto,
  AuthorizeSocialExportResponseDto,
  SocialAspectRatio,
  SocialExportScale,
  SocialExportSignatureInputDto,
} from '@vibestage/contracts';
import {
  buildSocialExportPlan,
  type SocialExportKind,
  type SocialExportMimeType,
  type SocialExportPlan,
  type SocialSlideCopyDraft,
} from '../domain/socialExportPlan.js';
import type { PresetCatalogItem, StudioParamValue } from '../domain/studioState.js';
import type {
  BrowserDownloadPort,
  SocialExportApiPort,
  SocialExportArchivePort,
  SocialSlideRendererPort,
} from './ports/socialExportPorts.js';
import { StudioApiError } from './ports/studioApiPort.js';
import type { RenderedStudioSocialSlide } from './ports/studioScenePort.js';

export interface SocialExportExecutionInput {
  readonly preset: PresetCatalogItem;
  readonly aspectRatio: SocialAspectRatio;
  readonly scale: SocialExportScale;
  readonly baseParameters: Readonly<Record<string, StudioParamValue>>;
  readonly slides: readonly SocialSlideCopyDraft[];
  readonly signature?: SocialExportSignatureInputDto | undefined;
  readonly mimeType?: SocialExportMimeType | undefined;
  readonly maxCarouselSlides?: number | undefined;
}

export type SocialExportProgressEvent =
  | { readonly phase: 'authorizing'; readonly totalSlides: number }
  | {
      readonly phase: 'rendering';
      readonly currentSlide: number;
      readonly totalSlides: number;
      readonly remainingDailyQuota: number;
    }
  | { readonly phase: 'packaging'; readonly totalSlides: number }
  | { readonly phase: 'committing'; readonly totalSlides: number };

export interface SocialExportDependencies {
  readonly apiPort: SocialExportApiPort;
  readonly renderer: SocialSlideRendererPort | null;
  readonly archivePort: SocialExportArchivePort;
  readonly downloadPort: BrowserDownloadPort;
  readonly signal?: AbortSignal | undefined;
  readonly onProgress?: ((event: SocialExportProgressEvent) => void) | undefined;
}

export type SocialExportExecutionResult =
  | {
      readonly ok: true;
      readonly kind: SocialExportKind;
      readonly filename: string;
      readonly slideCount: number;
      readonly remainingDailyQuota: number;
      readonly idempotentReplay: boolean;
      readonly byteLength: number;
    }
  | {
      readonly ok: false;
      readonly aborted: boolean;
      readonly errorCode: string;
      readonly errorMessage: string;
    };

interface PackagedExportArtifact {
  readonly blob: Blob;
  readonly filename: string;
  readonly byteLength: number;
}

function createAbortResult(): SocialExportExecutionResult {
  return {
    ok: false,
    aborted: true,
    errorCode: 'ERR_EXPORT_ABORTED',
    errorMessage: 'Đã hủy tiến trình xuất ảnh.',
  };
}

function formatSocialExportError(error: unknown, isAborted: boolean): SocialExportExecutionResult {
  if (isAborted || (error instanceof Error && error.name === 'AbortError')) {
    return createAbortResult();
  }
  if (error instanceof StudioApiError) {
    return { ok: false, aborted: false, errorCode: error.code, errorMessage: error.message };
  }
  const message =
    error instanceof Error && error.message.trim().length > 0
      ? error.message
      : 'Không thể hoàn tất quá trình xuất ảnh.';
  return { ok: false, aborted: false, errorCode: 'ERR_SOCIAL_EXPORT_FAILED', errorMessage: message };
}

function buildAuthorizePayload(
  input: SocialExportExecutionInput,
  plan: SocialExportPlan,
): AuthorizeSocialExportBodyDto {
  return {
    presetId: input.preset.id,
    aspectRatio: input.aspectRatio,
    scale: input.scale,
    slideCount: plan.slides.length,
    slides: input.slides.map((slide) => ({
      ...(plan.slots.primarySlot !== null && slide.headline !== undefined
        ? { headline: slide.headline }
        : {}),
      ...(plan.slots.secondarySlot !== null && slide.roleTag !== undefined ? { roleTag: slide.roleTag } : {}),
      ...(slide.body !== undefined ? { body: slide.body } : {}),
    })),
    baseParameters: { ...plan.baseParameters },
    ...(input.signature !== undefined ? { signature: input.signature } : {}),
  };
}

async function renderPlannedSlides(
  plan: SocialExportPlan,
  input: SocialExportExecutionInput,
  auth: AuthorizeSocialExportResponseDto,
  renderer: SocialSlideRendererPort,
  deps: SocialExportDependencies,
): Promise<RenderedStudioSocialSlide[] | null> {
  const renderedSlides: RenderedStudioSocialSlide[] = [];
  for (const slide of plan.slides) {
    if (deps.signal?.aborted) return null;
    deps.onProgress?.({
      phase: 'rendering',
      currentSlide: slide.index + 1,
      totalSlides: plan.slides.length,
      remainingDailyQuota: auth.remainingDailyQuota,
    });
    const rendered = await renderer.renderSocialSlide({
      aspectRatio: input.aspectRatio,
      scale: input.scale,
      width: auth.resolutionPx.width,
      height: auth.resolutionPx.height,
      slideParameters: { ...slide.parameters },
      ...(slide.body !== undefined ? { body: slide.body } : {}),
      signature: auth.effectiveSignature,
      ...(input.mimeType !== undefined ? { mimeType: input.mimeType } : {}),
    });
    if (deps.signal?.aborted) return null;
    if (rendered.blob.size === 0) {
      throw new Error(`Trang ${slide.index + 1} kết xuất Blob rỗng.`);
    }
    renderedSlides.push(rendered);
  }
  return renderedSlides;
}

async function packageExportArtifact(
  plan: SocialExportPlan,
  input: SocialExportExecutionInput,
  renderedSlides: readonly RenderedStudioSocialSlide[],
  deps: SocialExportDependencies,
): Promise<PackagedExportArtifact | null> {
  if (deps.signal?.aborted) return null;
  if (plan.kind === 'carousel_zip') {
    deps.onProgress?.({ phase: 'packaging', totalSlides: plan.slides.length });
    const built = await deps.archivePort.buildCarouselZip({
      slug: input.preset.slug,
      aspectRatio: input.aspectRatio,
      slides: renderedSlides.map((slide) => ({ blob: slide.blob, mimeType: slide.mimeType })),
    });
    if (deps.signal?.aborted) return null;
    return { blob: built.blob, filename: built.filename, byteLength: built.byteLength };
  }
  const first = renderedSlides[0]!;
  const filename = deps.archivePort.buildSingleSlideFilename(
    input.preset.slug,
    input.aspectRatio,
    first.mimeType,
  );
  return { blob: first.blob, filename, byteLength: first.blob.size };
}

// Điều phối chuẩn SPEC-005 & BR-025: plan -> authorize -> render -> zip -> commit TRƯỚC download (TC-048).
export async function executeSocialExportFlow(
  input: SocialExportExecutionInput,
  deps: SocialExportDependencies,
): Promise<SocialExportExecutionResult> {
  const planResult = buildSocialExportPlan({
    parameterGroups: input.preset.parameterGroups,
    baseParameters: input.baseParameters,
    slides: input.slides,
    maxCarouselSlides: input.maxCarouselSlides,
  });
  if (!planResult.ok) {
    return {
      ok: false,
      aborted: false,
      errorCode: planResult.errorCode,
      errorMessage: planResult.errorMessage,
    };
  }
  if (!deps.renderer) {
    return {
      ok: false,
      aborted: false,
      errorCode: 'ERR_RENDERER_NOT_READY',
      errorMessage: 'Khung cảnh 3D chưa sẵn sàng để kết xuất ảnh.',
    };
  }
  if (deps.signal?.aborted) return createAbortResult();

  const { plan } = planResult;
  try {
    deps.onProgress?.({ phase: 'authorizing', totalSlides: plan.slides.length });
    const auth = await deps.apiPort.authorizeSocialExport(buildAuthorizePayload(input, plan));
    if (deps.signal?.aborted) return createAbortResult();

    const renderedSlides = await renderPlannedSlides(plan, input, auth, deps.renderer, deps);
    if (!renderedSlides) return createAbortResult();

    const artifact = await packageExportArtifact(plan, input, renderedSlides, deps);
    if (!artifact || deps.signal?.aborted) return createAbortResult();

    deps.onProgress?.({ phase: 'committing', totalSlides: plan.slides.length });
    const committed = await deps.apiPort.commitSocialExport({ exportToken: auth.exportToken });
    deps.downloadPort.triggerDownload(artifact.blob, artifact.filename);

    return {
      ok: true,
      kind: plan.kind,
      filename: artifact.filename,
      slideCount: plan.slides.length,
      remainingDailyQuota: committed.remainingDailyQuota,
      idempotentReplay: committed.idempotentReplay,
      byteLength: artifact.byteLength,
    };
  } catch (error: unknown) {
    return formatSocialExportError(error, Boolean(deps.signal?.aborted));
  }
}
