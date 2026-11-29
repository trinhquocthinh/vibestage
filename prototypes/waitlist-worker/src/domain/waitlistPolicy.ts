// Luật miền thuần cho Waitlist (SPEC-018, BR-051) và Sự kiện phễu (SPEC-017, BR-050).

export const ALLOWED_PRODUCT_EVENTS = [
  'preset_opened',
  'param_changed_first',
  'social_export_committed',
  'scene_saved',
  'signup_completed',
  'stage_published',
  'remix_clicked',
  'remix_completed',
  'pro_intent_clicked',
  'badge_clicked',
] as const;

export type ProductEventName = (typeof ALLOWED_PRODUCT_EVENTS)[number];

export class DomainError extends Error {
  readonly code: string;
  readonly httpStatus: number;

  constructor(code: string, httpStatus: number, message: string) {
    super(message);
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export function normalizeEmail(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new DomainError('ERR_BAD_REQUEST', 400, 'Malformed email payload.');
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized.length < 5 || normalized.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    throw new DomainError('ERR_BAD_REQUEST', 400, 'Please enter a valid email address.');
  }
  return normalized;
}

export function assertWaitlistConsent(consent: unknown): void {
  if (consent !== true) {
    throw new DomainError(
      'ERR_WAITLIST_CONSENT_REQUIRED',
      422,
      'Please confirm you agree to be contacted.',
    );
  }
}

export function sanitizeRefTag(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().slice(0, 48);
  if (!trimmed) return null;
  return /^[a-zA-Z0-9_-]+$/.test(trimmed) ? trimmed : null;
}

export function assertProductEventName(raw: unknown): ProductEventName {
  if (typeof raw === 'string' && (ALLOWED_PRODUCT_EVENTS as readonly string[]).includes(raw)) {
    return raw as ProductEventName;
  }
  throw new DomainError('ERR_UNKNOWN_EVENT', 422, 'Unknown analytics event.');
}
