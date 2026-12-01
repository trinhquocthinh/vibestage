import { ERROR_CODE, ErrorEnvelopeSchema } from '@vibestage/contracts';
import { AppError } from '@api/shared/errors/AppError.js';

export const OAUTH_STATE_COOKIE_NAME = 'vs_oauth_state';
export const PENDING_OAUTH_COOKIE_NAME = 'vs_pending_oauth';
export const THIRTY_DAYS_SECONDS = 30 * 24 * 60 * 60;

export const AUTH_ERROR_RESPONSE = {
  description: 'Standard API error envelope',
  content: { 'application/json': { schema: ErrorEnvelopeSchema } },
};

export function formatAuthCookie(
  name: string,
  value: string,
  maxAgeSeconds: number,
  environment: string,
): string {
  const secure = environment === 'local' ? '' : '; Secure';
  return `${name}=${value}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`;
}

export function assertSameOriginRequest(
  secFetchSite: string | undefined,
  originHeader: string | undefined,
  appPublicOrigin: string,
): void {
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    throw new AppError(
      ERROR_CODE.ERR_BAD_REQUEST,
      403,
      'Cross-origin state-changing requests are not allowed.',
    );
  }
  if (originHeader && originHeader !== new URL(appPublicOrigin).origin) {
    throw new AppError(
      ERROR_CODE.ERR_BAD_REQUEST,
      403,
      'Cross-origin state-changing requests are not allowed.',
    );
  }
}
