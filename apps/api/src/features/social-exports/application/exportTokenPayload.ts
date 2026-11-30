import { SUBSCRIPTION_PLAN, type SubscriptionPlan } from '@vibestage/contracts';
import { parseJsonObject } from '../domain/resolveGuestActorKeys.js';

export const EXPORT_TOKEN_DOMAIN_TAG = 'vibestage:social-export:v1';
export const EXPORT_TOKEN_TTL_MS = 5 * 60 * 1000;

export interface SocialExportTokenPayload {
  readonly v: 1;
  readonly actorKey: string;
  readonly networkKey: string | null;
  readonly plan: SubscriptionPlan;
  readonly utcDate: string;
  readonly nonce: string;
  readonly iat: number;
  readonly exp: number;
}

const VALID_PLANS = new Set<string>([SUBSCRIPTION_PLAN.GUEST, SUBSCRIPTION_PLAN.FREE, SUBSCRIPTION_PLAN.PRO]);

function parseOptionalNetworkKey(raw: unknown): string | null | undefined {
  if (raw === null || raw === undefined) {
    return null;
  }
  if (typeof raw === 'string' && raw.startsWith('n:') && raw.length > 2) {
    return raw;
  }
  return undefined;
}

// Kiểm tra chặt cấu trúc payload JSON bên trong exportToken sau khi đã xác minh chữ ký HMAC.
export function parseExportTokenPayload(rawJson: string): SocialExportTokenPayload | null {
  const obj = parseJsonObject(rawJson);
  if (!obj) {
    return null;
  }
  const networkKey = parseOptionalNetworkKey(obj.networkKey);
  const expectedActorPrefix = obj.plan === SUBSCRIPTION_PLAN.GUEST ? 'g:' : 'u:';
  if (
    networkKey === undefined ||
    obj.v !== 1 ||
    typeof obj.actorKey !== 'string' ||
    !obj.actorKey.startsWith(expectedActorPrefix) ||
    obj.actorKey.length <= 2 ||
    typeof obj.plan !== 'string' ||
    !VALID_PLANS.has(obj.plan) ||
    typeof obj.utcDate !== 'string' ||
    obj.utcDate.length === 0 ||
    typeof obj.nonce !== 'string' ||
    obj.nonce.length === 0 ||
    typeof obj.iat !== 'number' ||
    !Number.isFinite(obj.iat) ||
    typeof obj.exp !== 'number' ||
    !Number.isFinite(obj.exp)
  ) {
    return null;
  }
  return {
    v: 1,
    actorKey: obj.actorKey,
    networkKey,
    plan: obj.plan as SubscriptionPlan,
    utcDate: obj.utcDate,
    nonce: obj.nonce,
    iat: obj.iat,
    exp: obj.exp,
  };
}
