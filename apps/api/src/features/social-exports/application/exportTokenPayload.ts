import { SUBSCRIPTION_PLAN, type SubscriptionPlan } from '@vibestage/contracts';

export const EXPORT_TOKEN_DOMAIN_TAG = 'vibestage:social-export:v1';
export const EXPORT_TOKEN_TTL_MS = 5 * 60 * 1000;

export interface SocialExportTokenPayload {
  readonly v: 1;
  readonly actorKey: string;
  readonly plan: SubscriptionPlan;
  readonly utcDate: string;
  readonly nonce: string;
  readonly iat: number;
  readonly exp: number;
}

const VALID_PLANS = new Set<string>([SUBSCRIPTION_PLAN.GUEST, SUBSCRIPTION_PLAN.FREE, SUBSCRIPTION_PLAN.PRO]);

// Kiểm tra chặt cấu trúc payload JSON bên trong exportToken sau khi đã xác minh chữ ký HMAC.
export function parseExportTokenPayload(rawJson: string): SocialExportTokenPayload | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') {
    return null;
  }
  const obj = parsed as Record<string, unknown>;
  if (
    obj.v !== 1 ||
    typeof obj.actorKey !== 'string' ||
    obj.actorKey.length === 0 ||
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
    plan: obj.plan as SubscriptionPlan,
    utcDate: obj.utcDate,
    nonce: obj.nonce,
    iat: obj.iat,
    exp: obj.exp,
  };
}
