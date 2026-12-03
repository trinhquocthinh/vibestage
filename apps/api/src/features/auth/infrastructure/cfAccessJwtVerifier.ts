import type { AccessJwtVerifier } from '@api/shared/middleware/adminAuth.js';
import {
  createInvalidAccessJwtError,
  isPlainRecord,
  normalizeTeamDomain,
  parseAccessJwt,
  verifyAccessClaims,
} from './cfAccessJwtClaims.js';

interface CfAccessJwtVerifierOptions {
  readonly cacheTtlMs?: number;
  readonly refetchCooldownMs?: number;
  readonly fetchTimeoutMs?: number;
  readonly fetchFn?: typeof fetch;
  readonly now?: () => number;
}

interface JwksCacheEntry {
  readonly keys: ReadonlyMap<string, CryptoKey>;
  readonly fetchedAtMs: number;
  readonly expiresAtMs: number;
}

const DEFAULT_JWKS_CACHE_TTL_MS = 5 * 60 * 1000;
const DEFAULT_REFETCH_COOLDOWN_MS = 30_000;
const DEFAULT_FETCH_TIMEOUT_MS = 5_000;
const MAX_CACHED_DOMAINS = 8;
const MAX_JWKS_KEYS = 16;
const MIN_RSA_MODULUS_BITS = 2048;
const PENDING_AUD_SUFFIX = '-pending-access-aud';
const RSA_VERIFY_ALGORITHM = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' } as const;

function isUsableRsaJwk(
  candidate: unknown,
): candidate is { readonly kid: string; readonly n: string; readonly e: string } {
  if (!isPlainRecord(candidate) || candidate.kty !== 'RSA') return false;
  if (typeof candidate.kid !== 'string' || candidate.kid.length === 0) return false;
  if (typeof candidate.n !== 'string' || candidate.n.length === 0) return false;
  if (typeof candidate.e !== 'string' || candidate.e.length === 0) return false;
  if (candidate.alg !== undefined && candidate.alg !== 'RS256') return false;
  if (candidate.use !== undefined && candidate.use !== 'sig') return false;
  if (
    candidate.key_ops !== undefined &&
    (!Array.isArray(candidate.key_ops) || !candidate.key_ops.includes('verify'))
  ) {
    return false;
  }
  return true;
}

async function importRsaVerifyKeys(rawKeys: unknown): Promise<ReadonlyMap<string, CryptoKey>> {
  if (!Array.isArray(rawKeys) || rawKeys.length === 0 || rawKeys.length > MAX_JWKS_KEYS) {
    throw createInvalidAccessJwtError();
  }
  const keyMap = new Map<string, CryptoKey>();
  for (const candidate of rawKeys) {
    if (!isUsableRsaJwk(candidate)) continue;
    try {
      const key = await crypto.subtle.importKey(
        'jwk',
        { kty: 'RSA', n: candidate.n, e: candidate.e, alg: 'RS256', ext: true },
        RSA_VERIFY_ALGORITHM,
        false,
        ['verify'],
      );
      const rsaAlg = key.algorithm as { readonly modulusLength?: unknown };
      if (typeof rsaAlg.modulusLength !== 'number' || rsaAlg.modulusLength < MIN_RSA_MODULUS_BITS) {
        continue;
      }
      keyMap.set(candidate.kid, key);
    } catch {
      // Bỏ qua khóa JWK lỗi định dạng để không làm hỏng các khóa hợp lệ khác trong bộ JWKS.
    }
  }
  if (keyMap.size === 0) throw createInvalidAccessJwtError();
  return keyMap;
}

async function fetchJwksKeys(
  normalizedTeamDomain: string,
  fetchTimeoutMs: number,
  fetchFn?: typeof fetch,
): Promise<ReadonlyMap<string, CryptoKey>> {
  const certsUrl = `${normalizedTeamDomain}/cdn-cgi/access/certs`;
  let response: Response;
  try {
    const activeFetch = fetchFn ?? globalThis.fetch;
    response = await activeFetch(certsUrl, {
      headers: { Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(fetchTimeoutMs),
    });
  } catch {
    throw createInvalidAccessJwtError();
  }
  if (!response.ok) throw createInvalidAccessJwtError();

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw createInvalidAccessJwtError();
  }
  if (!isPlainRecord(body)) throw createInvalidAccessJwtError();
  return importRsaVerifyKeys(body.keys);
}

// Bộ xác minh JWT RS256 Cloudflare Access dùng Web Crypto thuần kèm cache JWKS có cooldown chống DoS (TS §5.1).
export function createCfAccessJwtVerifier(options: CfAccessJwtVerifierOptions = {}): AccessJwtVerifier {
  const cacheTtlMs = options.cacheTtlMs ?? DEFAULT_JWKS_CACHE_TTL_MS;
  const refetchCooldownMs = options.refetchCooldownMs ?? DEFAULT_REFETCH_COOLDOWN_MS;
  const fetchTimeoutMs = options.fetchTimeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
  const nowFn = options.now ?? (() => Date.now());
  const jwksCache = new Map<string, JwksCacheEntry>();

  async function resolvePublicKey(
    normalizedTeamDomain: string,
    kid: string,
    nowMs: number,
  ): Promise<CryptoKey> {
    const cached = jwksCache.get(normalizedTeamDomain);
    if (cached && nowMs < cached.expiresAtMs) {
      const hit = cached.keys.get(kid);
      if (hit) return hit;
      // Chặn khuếch đại subrequest khi kẻ tấn công gửi kid lạ liên tục trong cửa sổ cooldown.
      if (nowMs - cached.fetchedAtMs < refetchCooldownMs) {
        throw createInvalidAccessJwtError();
      }
    }

    const freshKeys = await fetchJwksKeys(normalizedTeamDomain, fetchTimeoutMs, options.fetchFn);
    if (!jwksCache.has(normalizedTeamDomain) && jwksCache.size >= MAX_CACHED_DOMAINS) {
      const oldestDomain = jwksCache.keys().next().value;
      if (oldestDomain !== undefined) jwksCache.delete(oldestDomain);
    }
    jwksCache.set(normalizedTeamDomain, {
      keys: freshKeys,
      fetchedAtMs: nowMs,
      expiresAtMs: nowMs + cacheTtlMs,
    });
    const matched = freshKeys.get(kid);
    if (!matched) throw createInvalidAccessJwtError();
    return matched;
  }

  return {
    async verify({ token, teamDomain, expectedAud }) {
      const normalizedTeamDomain = normalizeTeamDomain(teamDomain);
      const normalizedAud = expectedAud.trim();
      if (normalizedAud.length === 0 || normalizedAud.endsWith(PENDING_AUD_SUFFIX)) {
        throw createInvalidAccessJwtError();
      }

      const parsed = parseAccessJwt(token);
      const nowMs = nowFn();
      const identity = verifyAccessClaims(parsed.payload, normalizedTeamDomain, normalizedAud, nowMs);
      const publicKey = await resolvePublicKey(normalizedTeamDomain, parsed.kid, nowMs);

      let signatureValid = false;
      try {
        signatureValid = await crypto.subtle.verify(
          { name: 'RSASSA-PKCS1-v1_5' },
          publicKey,
          parsed.signature,
          parsed.signingInput,
        );
      } catch {
        throw createInvalidAccessJwtError();
      }
      if (!signatureValid) throw createInvalidAccessJwtError();
      return identity;
    },
  };
}
