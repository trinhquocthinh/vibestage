import { ErrorEnvelopeSchema } from '@vibestage/contracts';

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
