import { parseCookieValue } from '@api/shared/auth/hashSessionToken.js';
import { hmacSha256Hex, signSignedToken, verifySignedToken } from '@api/shared/utils/crypto/hmacSign.js';
import { computeGuestQuotaKeyInput, normalizeClientIp } from './computeGuestQuotaKey.js';

const GUEST_QUOTA_COOKIE_NAME = 'vs_guest_q';
const GUEST_QUOTA_COOKIE_DOMAIN_TAG = 'vibestage:guest-quota:v1';
const GUEST_QUOTA_COOKIE_MAX_AGE_SEC = 31_536_000;

const GUEST_ID_HEX_PATTERN = /^[0-9a-f]{32}$/u;
const GUEST_ID_BYTE_LENGTH = 16;

// Giải mã an toàn chuỗi JSON dạng bản ghi đối tượng phẳng, trả null nếu sai định dạng hoặc mảng.
export function parseJsonObject(rawJson: string): Record<string, unknown> | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }
  return parsed as Record<string, unknown>;
}

export interface ResolveGuestActorKeysInput {
  readonly cookieHeader: string | undefined;
  readonly cfConnectingIp: string | undefined;
  readonly environment: string;
  readonly quotaSecret: string;
  readonly utcDate: string;
  readonly generateGuestId?: (() => string) | undefined;
}

export interface ResolvedGuestActorKeys {
  readonly actorKey: string;
  readonly networkKey: string;
  readonly setCookieHeader: string | null;
}

function generateRandomGuestIdHex(): string {
  const bytes = new Uint8Array(GUEST_ID_BYTE_LENGTH);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function parseVerifiedGuestId(rawJson: string): string | null {
  const obj = parseJsonObject(rawJson);
  if (!obj || obj.v !== 1 || typeof obj.gid !== 'string' || !GUEST_ID_HEX_PATTERN.test(obj.gid)) {
    return null;
  }
  return obj.gid;
}

function buildGuestQuotaSetCookieHeader(signedToken: string, environment: string): string {
  const secureFlag = environment !== 'local' ? '; Secure' : '';
  return `${GUEST_QUOTA_COOKIE_NAME}=${signedToken}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${GUEST_QUOTA_COOKIE_MAX_AGE_SEC}${secureFlag}`;
}

// Đọc và xác minh chữ ký HMAC của cookie vs_guest_q; trả về g:<gid> nếu hợp lệ, ngược lại null (BR-056).
export async function extractVerifiedGuestActorKey(
  cookieHeader: string | undefined,
  quotaSecret: string,
): Promise<string | null> {
  const rawToken = parseCookieValue(cookieHeader, GUEST_QUOTA_COOKIE_NAME);
  if (!rawToken) {
    return null;
  }
  const verifiedJson = await verifySignedToken(quotaSecret, GUEST_QUOTA_COOKIE_DOMAIN_TAG, rawToken);
  if (!verifiedJson) {
    return null;
  }
  const gid = parseVerifiedGuestId(verifiedJson);
  return gid ? `g:${gid}` : null;
}

// Phân giải cặp khóa (actorKey theo cookie vs_guest_q, networkKey theo HMAC IP+UTC) cho guest (BR-056, §5.1.3).
export async function resolveGuestActorKeys(
  input: ResolveGuestActorKeysInput,
): Promise<ResolvedGuestActorKeys> {
  const ip = normalizeClientIp(input.cfConnectingIp, input.environment);
  const [verifiedActorKey, networkHmacHex] = await Promise.all([
    extractVerifiedGuestActorKey(input.cookieHeader, input.quotaSecret),
    hmacSha256Hex(input.quotaSecret, computeGuestQuotaKeyInput(ip, input.utcDate)),
  ]);
  const networkKey = `n:${networkHmacHex}`;

  if (verifiedActorKey) {
    return {
      actorKey: verifiedActorKey,
      networkKey,
      setCookieHeader: null,
    };
  }

  const gid = input.generateGuestId ? input.generateGuestId() : generateRandomGuestIdHex();
  const signedToken = await signSignedToken(
    input.quotaSecret,
    GUEST_QUOTA_COOKIE_DOMAIN_TAG,
    JSON.stringify({ v: 1, gid }),
  );

  return {
    actorKey: `g:${gid}`,
    networkKey,
    setCookieHeader: buildGuestQuotaSetCookieHeader(signedToken, input.environment),
  };
}
