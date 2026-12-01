import {
  AuthSessionResponseSchema,
  AuthorizeSocialExportResponseSchema,
  CommitSocialExportResponseSchema,
  ErrorEnvelopeSchema,
  SceneDtoSchema,
  type AuthorizeSocialExportBodyDto,
  type AuthorizeSocialExportResponseDto,
  type CommitSocialExportBodyDto,
  type CommitSocialExportResponseDto,
  type SceneDto,
  type ScenePresetSummaryDto,
} from '@vibestage/contracts';
import { createApiClient } from '@web/shared/api/createApiClient.js';
import type { SocialExportApiPort } from '../application/ports/socialExportPorts.js';
import {
  StudioApiError,
  type CreateDraftSceneInput,
  type PublishSceneWithPosterInput,
  type StudioApiPort,
} from '../application/ports/studioApiPort.js';
import type { StudioSessionIdentity } from '../domain/studioState.js';

function parseApiError(payload: unknown, fallbackMessage: string, status?: number): StudioApiError {
  const parsed = ErrorEnvelopeSchema.safeParse(payload);
  if (parsed.success) {
    return new StudioApiError(parsed.data.error.code, parsed.data.error.message, status);
  }
  return new StudioApiError('ERR_INTERNAL', fallbackMessage, status);
}

async function readJsonSafe(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

async function fetchSessionUser(baseUrl: string): Promise<StudioSessionIdentity | null> {
  try {
    const response = await fetch(`${baseUrl}/api/v1/auth/session`, {
      method: 'GET',
      credentials: 'include',
    });
    if (!response.ok) return null;
    const parsed = AuthSessionResponseSchema.safeParse(await readJsonSafe(response));
    if (!parsed.success || !parsed.data.authenticated || !parsed.data.user) {
      return null;
    }
    const { id, email, displayName, subscriptionPlan } = parsed.data.user;
    return { id, email, displayName, subscriptionPlan };
  } catch {
    return null;
  }
}

async function patchSceneWithPoster(baseUrl: string, input: PublishSceneWithPosterInput): Promise<SceneDto> {
  const formData = new FormData();
  formData.set('title', input.title);
  formData.set('parameters', JSON.stringify(input.parameters));
  formData.set('targetStatus', 'published');
  const posterFile = new File([input.posterBlob], 'poster.webp', {
    type: input.posterBlob.type || 'image/webp',
  });
  formData.set('poster', posterFile);

  const response = await fetch(`${baseUrl}/api/v1/scenes/${encodeURIComponent(input.sceneId)}`, {
    method: 'PATCH',
    credentials: 'include',
    body: formData,
  });
  const payload = await readJsonSafe(response);
  if (!response.ok) {
    throw parseApiError(payload, 'Failed to publish scene with ScenePoster.', response.status);
  }
  const parsedScene = SceneDtoSchema.safeParse(payload);
  if (!parsedScene.success) {
    throw new StudioApiError('ERR_INTERNAL', 'Malformed scene payload returned by API.', response.status);
  }
  return parsedScene.data;
}

async function postValidatedJson<TResponse>(
  baseUrl: string,
  path: string,
  body: unknown,
  parse: (
    payload: unknown,
  ) => { readonly success: true; readonly data: TResponse } | { readonly success: false },
  fallbackError: string,
): Promise<TResponse> {
  const response = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const payload = await readJsonSafe(response);
  if (!response.ok) {
    throw parseApiError(payload, fallbackError, response.status);
  }
  const parsed = parse(payload);
  if (!parsed.success) {
    throw new StudioApiError('ERR_INTERNAL', 'Malformed API response payload.', response.status);
  }
  return parsed.data;
}

export function createHttpStudioApiAdapter(baseUrl = ''): StudioApiPort & SocialExportApiPort {
  const client = createApiClient(baseUrl);

  return {
    async listPresets(): Promise<readonly ScenePresetSummaryDto[]> {
      const { data, error, response } = await client.GET('/api/v1/scene-presets');
      if (error || !data) {
        throw parseApiError(error, 'Failed to load scene presets.', response.status);
      }
      return data.items as ScenePresetSummaryDto[];
    },

    getSessionUser: () => fetchSessionUser(baseUrl),

    async createDraftScene(input: CreateDraftSceneInput): Promise<SceneDto> {
      const { data, error, response } = await client.POST('/api/v1/scenes', {
        body: { presetId: input.presetId, title: input.title, parameters: input.parameters },
      });
      if (error || !data) {
        throw parseApiError(error, 'Failed to create draft scene.', response.status);
      }
      return data as SceneDto;
    },

    publishSceneWithPoster: (input: PublishSceneWithPosterInput) => patchSceneWithPoster(baseUrl, input),

    authorizeSocialExport: (input: AuthorizeSocialExportBodyDto): Promise<AuthorizeSocialExportResponseDto> =>
      postValidatedJson(
        baseUrl,
        '/api/v1/social-exports/authorize',
        input,
        (payload) => AuthorizeSocialExportResponseSchema.safeParse(payload),
        'Failed to authorize social export.',
      ),

    commitSocialExport: (input: CommitSocialExportBodyDto): Promise<CommitSocialExportResponseDto> =>
      postValidatedJson(
        baseUrl,
        '/api/v1/social-exports/commit',
        input,
        (payload) => CommitSocialExportResponseSchema.safeParse(payload),
        'Failed to commit social export quota.',
      ),
  };
}
