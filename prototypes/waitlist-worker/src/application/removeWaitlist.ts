import { DomainError, normalizeEmail } from '../domain/waitlistPolicy.ts';
import type { WaitlistRepositoryPort } from './ports.ts';

export interface RemoveWaitlistInput {
  readonly email: unknown;
  readonly token: unknown;
}

export async function removeWaitlist(
  input: RemoveWaitlistInput,
  deps: {
    readonly waitlistRepo: WaitlistRepositoryPort;
    readonly verifyToken: (email: string, token: string) => Promise<boolean>;
  },
): Promise<{ readonly removed: true }> {
  const email = normalizeEmail(input.email);
  if (typeof input.token !== 'string' || !input.token.trim()) {
    throw new DomainError('ERR_BAD_REQUEST', 400, 'Removal token is required.');
  }
  const valid = await deps.verifyToken(email, input.token.trim());
  if (!valid) {
    throw new DomainError('ERR_BAD_REQUEST', 400, 'Invalid waitlist removal token.');
  }
  await deps.waitlistRepo.deleteByEmail(email);
  return { removed: true };
}
