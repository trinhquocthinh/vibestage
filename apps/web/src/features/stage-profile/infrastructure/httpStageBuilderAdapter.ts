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
import { StageBuilderClientError, type StageBuilderPort } from '../application/ports/stageBuilderPort.js';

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
  if (!response.ok) {
    throw toClientError(json, fallbackError, response.status);
  }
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

// Adapter HTTP kết nối màn /builder tới API phiên & hồ sơ lưới StageProfile trên Cloudflare Worker.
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

    upsertMyStageProfile: (payload: UpsertStageProfileRequest): Promise<StageProfileDto> =>
      requestStageApi(
        `${baseUrl}/api/v1/stage-profiles/me`,
        {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        },
        (raw) => StageProfileDtoSchema.safeParse(raw),
        'Failed to save stage profile.',
      ),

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
