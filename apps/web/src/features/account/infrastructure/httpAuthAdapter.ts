import {
  AuthSessionResponseSchema,
  CompleteRegistrationResponseSchema,
  ErrorEnvelopeSchema,
  StartOAuthLoginResponseSchema,
  type AuthSessionResponseDto,
  type CompleteRegistrationBodyDto,
  type CompleteRegistrationResponseDto,
  type OAuthProvider,
  type StartOAuthLoginResponseDto,
} from '@vibestage/contracts';
import {
  clearBrowserTransientDraft,
  readBrowserTransientDraftRaw,
  writeBrowserStudioHandoff,
} from '@web/shared/auth/browserDraftStorage.js';
import { parseTransientDraftPayload } from '../domain/authOnboardingPolicy.js';
import {
  AuthClientError,
  type AuthApiPort,
  type DraftSessionStoragePort,
} from '../application/ports/authPorts.js';

async function readJsonSafely(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function buildAuthError(payload: unknown, fallbackMessage: string, status: number): AuthClientError {
  const parsed = ErrorEnvelopeSchema.safeParse(payload);
  if (parsed.success) {
    return new AuthClientError(parsed.data.error.code, parsed.data.error.message, status);
  }
  return new AuthClientError('ERR_INTERNAL', fallbackMessage, status);
}

async function fetchValidatedJson<T>(
  url: string,
  init: RequestInit,
  parse: (raw: unknown) => { readonly success: true; readonly data: T } | { readonly success: false },
  fallbackError: string,
): Promise<T> {
  const response = await fetch(url, { ...init, credentials: 'include' });
  const payload = await readJsonSafely(response);
  if (!response.ok) {
    throw buildAuthError(payload, fallbackError, response.status);
  }
  const parsed = parse(payload);
  if (!parsed.success) {
    throw new AuthClientError('ERR_INTERNAL', 'Malformed authentication payload.', response.status);
  }
  return parsed.data;
}

// Adapter HTTP cho cụm API OAuth PKCE & đăng ký điều khoản (/api/v1/auth/*).
export function createHttpAuthApiAdapter(baseUrl = ''): AuthApiPort {
  return {
    getSession: (): Promise<AuthSessionResponseDto> =>
      fetchValidatedJson(
        `${baseUrl}/api/v1/auth/session`,
        { method: 'GET' },
        (raw) => AuthSessionResponseSchema.safeParse(raw),
        'Failed to read session status.',
      ),

    startOAuthLogin: (
      provider: OAuthProvider,
      redirectAfterLogin: string,
    ): Promise<StartOAuthLoginResponseDto> =>
      fetchValidatedJson(
        `${baseUrl}/api/v1/auth/oauth/${encodeURIComponent(provider)}/start`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ redirectAfterLogin }),
        },
        (raw) => StartOAuthLoginResponseSchema.safeParse(raw),
        'Unable to initialize OAuth sign-in.',
      ),

    completeRegistration: (body: CompleteRegistrationBodyDto): Promise<CompleteRegistrationResponseDto> =>
      fetchValidatedJson(
        `${baseUrl}/api/v1/auth/complete-registration`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        },
        (raw) => CompleteRegistrationResponseSchema.safeParse(raw),
        'Unable to complete registration.',
      ),

    async logout(): Promise<void> {
      const response = await fetch(`${baseUrl}/api/v1/auth/logout`, {
        method: 'POST',
        credentials: 'include',
      });
      if (!response.ok) {
        const payload = await readJsonSafely(response);
        throw buildAuthError(payload, 'Unable to sign out.', response.status);
      }
    },
  };
}

export function createSessionDraftStorageAdapter(): DraftSessionStoragePort {
  return {
    readDraft: () => parseTransientDraftPayload(readBrowserTransientDraftRaw()),
    clearDraft: () => clearBrowserTransientDraft(),
    writeHandoff: (handoff) => writeBrowserStudioHandoff(handoff),
  };
}
