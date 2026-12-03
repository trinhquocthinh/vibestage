import { ERROR_CODE } from '@vibestage/contracts';
import { AppError } from '@api/shared/errors/AppError.js';
import type { AdminIdentity } from '@api/shared/middleware/adminAuth.js';

interface ParsedAccessJwt {
  readonly kid: string;
  readonly payload: Record<string, unknown>;
  readonly signingInput: Uint8Array<ArrayBuffer>;
  readonly signature: Uint8Array<ArrayBuffer>;
}

const MAX_JWT_LENGTH = 16_384;
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/u;
const CF_ACCESS_HOST_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.cloudflareaccess\.com$/iu;
const ADMIN_EMAIL_PATTERN = /^[^\s,@]+@[^\s,@]+\.[^\s,@]+$/u;

export function createInvalidAccessJwtError(): AppError {
  return new AppError(
    ERROR_CODE.ERR_ACCESS_JWT_INVALID,
    401,
    'Administrator access token is missing or invalid.',
  );
}

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Khóa chặt teamDomain về chuẩn https://<team>.cloudflareaccess.com không port/path/credentials để chống SSRF (TS §5.1).
export function normalizeTeamDomain(rawTeamDomain: string): string {
  const trimmed = rawTeamDomain.trim().replace(/\/+$/u, '');
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw createInvalidAccessJwtError();
  }
  const hasInvalidParts =
    parsed.protocol !== 'https:' ||
    parsed.port.length > 0 ||
    !CF_ACCESS_HOST_PATTERN.test(parsed.hostname) ||
    parsed.pathname !== '/' ||
    parsed.search.length > 0 ||
    parsed.hash.length > 0 ||
    parsed.username.length > 0 ||
    parsed.password.length > 0;
  if (hasInvalidParts) throw createInvalidAccessJwtError();
  return parsed.origin;
}

function decodeBase64Url(segment: string): Uint8Array<ArrayBuffer> {
  if (segment.length === 0 || segment.length % 4 === 1 || !BASE64URL_PATTERN.test(segment)) {
    throw createInvalidAccessJwtError();
  }
  const padded = segment.replace(/-/gu, '+').replace(/_/gu, '/') + '='.repeat((4 - (segment.length % 4)) % 4);
  let binary: string;
  try {
    binary = atob(padded);
  } catch {
    throw createInvalidAccessJwtError();
  }
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function decodeJsonSegment(segment: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(decodeBase64Url(segment)));
    if (!isPlainRecord(parsed)) throw createInvalidAccessJwtError();
    return parsed;
  } catch {
    throw createInvalidAccessJwtError();
  }
}

// Phân tách JWT 3 phần base64url nghiêm ngặt: chỉ chấp nhận RS256, bắt buộc kid, chặn header.crit và token quá dài.
export function parseAccessJwt(rawToken: string): ParsedAccessJwt {
  const trimmed = rawToken.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_JWT_LENGTH) throw createInvalidAccessJwtError();
  const parts = trimmed.split('.');
  if (parts.length !== 3) throw createInvalidAccessJwtError();
  const [headerB64, payloadB64, signatureB64] = parts as [string, string, string];

  const header = decodeJsonSegment(headerB64);
  if (
    header.alg !== 'RS256' ||
    typeof header.kid !== 'string' ||
    header.kid.trim().length === 0 ||
    header.crit !== undefined
  ) {
    throw createInvalidAccessJwtError();
  }

  const payload = decodeJsonSegment(payloadB64);
  const encoded = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const signingInput = new Uint8Array(new ArrayBuffer(encoded.byteLength));
  signingInput.set(encoded);
  return { kid: header.kid, payload, signingInput, signature: decodeBase64Url(signatureB64) };
}

// Xác minh claim iss/aud/exp/nbf/email trước khi tải JWKS nhằm cắt toàn bộ subrequest rác (TS §5.1).
export function verifyAccessClaims(
  payload: Record<string, unknown>,
  normalizedTeamDomain: string,
  normalizedAud: string,
  nowMs: number,
): AdminIdentity {
  if (payload.iss !== normalizedTeamDomain) throw createInvalidAccessJwtError();

  const audValid =
    typeof payload.aud === 'string'
      ? payload.aud === normalizedAud
      : Array.isArray(payload.aud) &&
        payload.aud.every((entry) => typeof entry === 'string') &&
        payload.aud.includes(normalizedAud);
  if (!audValid) throw createInvalidAccessJwtError();

  const nowSeconds = Math.floor(nowMs / 1000);
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp) || !(nowSeconds < payload.exp)) {
    throw createInvalidAccessJwtError();
  }
  if (
    payload.nbf !== undefined &&
    (typeof payload.nbf !== 'number' || !Number.isFinite(payload.nbf) || nowSeconds < payload.nbf)
  ) {
    throw createInvalidAccessJwtError();
  }

  const normalizedEmail = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  if (!ADMIN_EMAIL_PATTERN.test(normalizedEmail)) throw createInvalidAccessJwtError();
  return { email: normalizedEmail };
}
