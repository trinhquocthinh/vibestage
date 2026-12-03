import {
  AuthSessionResponseSchema,
  ERROR_CODE,
  ErrorEnvelopeSchema,
  MyStageProfileResponseSchema,
  StageProfileDtoSchema,
  type AuthSessionResponseDto,
  type MyStageProfileResponse,
  type StageProfileDto,
  type UpsertStageProfileRequest,
} from '@vibestage/contracts';
import {
  StageBuilderClientError,
  type RenderStageOgPosterInput,
  type StageBuilderPort,
} from '../application/ports/stageBuilderPort.js';

const SAFE_INTERNAL_MEDIA_PATTERN = /^\/media\/[A-Za-z0-9/_.-]+$/;

function isSafeInternalMediaPath(url: string | null): url is string {
  if (!url || !SAFE_INTERNAL_MEDIA_PATTERN.test(url)) return false;
  return !url.includes('..') && !url.includes('//');
}

async function loadInternalPosterBitmap(
  baseUrl: string,
  heroPosterUrl: string | null,
): Promise<{
  readonly image: CanvasImageSource;
  readonly width: number;
  readonly height: number;
  readonly close: () => void;
} | null> {
  if (!isSafeInternalMediaPath(heroPosterUrl) || typeof fetch !== 'function') return null;
  try {
    const res = await fetch(`${baseUrl}${heroPosterUrl}`, { method: 'GET', credentials: 'omit' });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(blob);
      return { image: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    }
    return null;
  } catch {
    return null;
  }
}

async function parseBodyJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function toClientError(body: unknown, fallback: string, httpStatus: number): StageBuilderClientError {
  const envelope = ErrorEnvelopeSchema.safeParse(body);
  if (envelope.success) {
    return new StageBuilderClientError(envelope.data.error.code, envelope.data.error.message, httpStatus);
  }
  return new StageBuilderClientError(ERROR_CODE.ERR_INTERNAL, fallback, httpStatus);
}

async function requestStageApi<T>(
  endpoint: string,
  options: RequestInit,
  validate: (input: unknown) => { readonly success: true; readonly data: T } | { readonly success: false },
  fallbackError: string,
): Promise<T> {
  const response = await fetch(endpoint, { ...options, credentials: 'include' });
  const json = await parseBodyJson(response);
  if (!response.ok) throw toClientError(json, fallbackError, response.status);
  const checked = validate(json);
  if (!checked.success) {
    throw new StageBuilderClientError(
      ERROR_CODE.ERR_INTERNAL,
      'Unexpected stage profile response shape.',
      response.status,
    );
  }
  return checked.data;
}

function buildUpsertRequestInit(payload: UpsertStageProfileRequest, ogPosterBlob?: Blob | null): RequestInit {
  if (ogPosterBlob && ogPosterBlob.size > 0) {
    const form = new FormData();
    form.append('payload', JSON.stringify(payload));
    const ext = ogPosterBlob.type === 'image/png' ? 'png' : 'webp';
    form.append('ogPosterBlob', ogPosterBlob, `og-poster.${ext}`);
    return { method: 'PUT', body: form };
  }
  return {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  };
}

// Adapter HTTP kết nối màn /builder tới API phiên, hồ sơ lưới StageProfile và Canvas 2D OG (0 KB Three.js).
export function createHttpStageBuilderAdapter(baseUrl = ''): StageBuilderPort {
  return {
    getSession: (): Promise<AuthSessionResponseDto> =>
      requestStageApi(
        `${baseUrl}/api/v1/auth/session`,
        { method: 'GET' },
        (raw) => AuthSessionResponseSchema.safeParse(raw),
        'Failed to verify session.',
      ),

    getMyStageProfile: (): Promise<MyStageProfileResponse> =>
      requestStageApi(
        `${baseUrl}/api/v1/stage-profiles/me`,
        { method: 'GET' },
        (raw) => MyStageProfileResponseSchema.safeParse(raw),
        'Failed to load your stage profile.',
      ),

    upsertMyStageProfile: (
      payload: UpsertStageProfileRequest,
      ogPosterBlob?: Blob | null,
    ): Promise<StageProfileDto> =>
      requestStageApi(
        `${baseUrl}/api/v1/stage-profiles/me`,
        buildUpsertRequestInit(payload, ogPosterBlob),
        (raw) => StageProfileDtoSchema.safeParse(raw),
        'Failed to save stage profile.',
      ),

    async renderOgPoster(input: RenderStageOgPosterInput): Promise<Blob> {
      const { renderStageOgImage } = await import('@vibestage/scene-engine/canvas2d');
      const loaded = await loadInternalPosterBitmap(baseUrl, input.heroPosterUrl);
      try {
        const rendered = await renderStageOgImage({
          displayName: input.displayName,
          handle: input.handle,
          showFooterBadge: input.showFooterBadge,
          heroPosterImage: loaded?.image ?? null,
          heroPosterWidth: loaded?.width ?? 0,
          heroPosterHeight: loaded?.height ?? 0,
        });
        return rendered.blob;
      } finally {
        loaded?.close();
      }
    },

    async logout(): Promise<void> {
      const response = await fetch(`${baseUrl}/api/v1/auth/logout`, {
        method: 'POST',
        credentials: 'include',
      });
      if (!response.ok) {
        throw toClientError(await parseBodyJson(response), 'Unable to sign out.', response.status);
      }
    },
  };
}
