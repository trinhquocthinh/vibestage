import {
  DomainError,
  assertWaitlistConsent,
  normalizeEmail,
  sanitizeRefTag,
} from '../domain/waitlistPolicy.ts';
import type { RateLimitPort, WaitlistRepositoryPort } from './ports.ts';

export interface JoinWaitlistInput {
  readonly email: unknown;
  readonly consent: unknown;
  readonly ref?: unknown;
  readonly rateLimitKey: string;
  readonly nowIso?: string;
  readonly windowStartEpoch?: number;
}

export async function joinWaitlist(
  input: JoinWaitlistInput,
  deps: { readonly waitlistRepo: WaitlistRepositoryPort; readonly rateLimiter: RateLimitPort },
): Promise<{ readonly joined: true }> {
  assertWaitlistConsent(input.consent);
  const email = normalizeEmail(input.email);

  const windowStart = input.windowStartEpoch ?? Math.floor(Date.now() / 60000) * 60;
  const allowed = await deps.rateLimiter.consumeHit(input.rateLimitKey, windowStart, 10);
  if (!allowed) {
    throw new DomainError(
      'ERR_RATE_LIMITED',
      429,
      'Too many requests. Please wait a moment and try again.',
    );
  }

  await deps.waitlistRepo.insertIdempotent({
    email,
    consentedAt: input.nowIso ?? new Date().toISOString(),
    ref: sanitizeRefTag(input.ref),
  });

  return { joined: true };
}
