import { ERROR_CODE } from '@vibestage/contracts';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '@api/shared/errors/AppError.js';
import { createCfAccessJwtVerifier } from './cfAccessJwtVerifier.js';

const TEAM_DOMAIN = 'https://toniboy.cloudflareaccess.com';
const CERTS_URL = `${TEAM_DOMAIN}/cdn-cgi/access/certs`;
const EXPECTED_AUD = 'local-dev-aud';
const BASE_NOW_MS = 1_764_500_000_000;
const BASE_NOW_SEC = Math.floor(BASE_NOW_MS / 1000);
const BASE_CLAIMS = {
  iss: TEAM_DOMAIN,
  aud: [EXPECTED_AUD],
  exp: BASE_NOW_SEC + 600,
  email: 'admin@vibestage.test',
};

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/gu, '-').replace(/\//gu, '_').replace(/=+$/u, '');
}

const encodeJson = (v: unknown) => toBase64Url(new TextEncoder().encode(JSON.stringify(v)));

async function generateRsaKeyPair(kid: string, modulusLength = 2048) {
  const pair = (await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair;
  const exported = (await crypto.subtle.exportKey('jwk', pair.publicKey)) as JsonWebKey;
  return { privateKey: pair.privateKey, publicJwk: { ...exported, kid, alg: 'RS256', use: 'sig' } };
}

async function signJwt(
  privateKey: CryptoKey,
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
): Promise<string> {
  const head = encodeJson(header);
  const body = encodeJson(payload);
  const sig = await crypto.subtle.sign(
    { name: 'RSASSA-PKCS1-v1_5' },
    privateKey,
    new TextEncoder().encode(`${head}.${body}`),
  );
  return `${head}.${body}.${toBase64Url(new Uint8Array(sig))}`;
}

async function expectInvalidAccessJwt(promise: Promise<unknown>): Promise<void> {
  try {
    await promise;
    expect.unreachable('Kỳ vọng verifier phải ném AppError 401 ERR_ACCESS_JWT_INVALID.');
  } catch (error: unknown) {
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).httpStatus).toBe(401);
    expect((error as AppError).code).toBe(ERROR_CODE.ERR_ACCESS_JWT_INVALID);
  }
}

describe('cfAccessJwtVerifier (E5-S1-T1, TS §5.1)', () => {
  it('xác minh JWT RS256 hợp lệ (aud mảng & chuỗi), chuẩn hóa email và gửi fetch kèm redirect:error + AbortSignal', async () => {
    const keyV1 = await generateRsaKeyPair('kid-v1');
    const fetchFn = vi.fn<typeof fetch>(async () => Response.json({ keys: [keyV1.publicJwk] }));
    const verifier = createCfAccessJwtVerifier({ fetchFn, now: () => BASE_NOW_MS });

    const tokenArrayAud = await signJwt(
      keyV1.privateKey,
      { alg: 'RS256', kid: 'kid-v1', typ: 'JWT' },
      {
        ...BASE_CLAIMS,
        aud: ['other-aud', EXPECTED_AUD],
        nbf: BASE_NOW_SEC - 10,
        email: '  Admin.Ops@VibeStage.Test  ',
      },
    );
    await expect(
      verifier.verify({ token: tokenArrayAud, teamDomain: `${TEAM_DOMAIN}/`, expectedAud: EXPECTED_AUD }),
    ).resolves.toEqual({ email: 'admin.ops@vibestage.test' });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn).toHaveBeenCalledWith(
      CERTS_URL,
      expect.objectContaining({
        headers: { Accept: 'application/json' },
        redirect: 'error',
        signal: expect.any(AbortSignal),
      }),
    );

    const tokenStringAud = await signJwt(
      keyV1.privateKey,
      { alg: 'RS256', kid: 'kid-v1' },
      { ...BASE_CLAIMS, aud: EXPECTED_AUD, nbf: BASE_NOW_SEC, email: 'owner@vibestage.test' },
    );
    await expect(
      verifier.verify({ token: tokenStringAud, teamDomain: TEAM_DOMAIN, expectedAud: EXPECTED_AUD }),
    ).resolves.toEqual({ email: 'owner@vibestage.test' });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('áp dụng cooldown khi miss kid để chống bypass cache và refetch sau cooldown khi xoay khóa', async () => {
    const keyV1 = await generateRsaKeyPair('kid-v1');
    const keyV2 = await generateRsaKeyPair('kid-v2');
    let currentTimeMs = BASE_NOW_MS;
    let currentKeys = [keyV1.publicJwk];
    const fetchFn = vi.fn<typeof fetch>(async () => Response.json({ keys: currentKeys }));
    const verifier = createCfAccessJwtVerifier({
      fetchFn,
      refetchCooldownMs: 30_000,
      now: () => currentTimeMs,
    });

    const tokenV1 = await signJwt(keyV1.privateKey, { alg: 'RS256', kid: 'kid-v1' }, BASE_CLAIMS);
    await expect(
      verifier.verify({ token: tokenV1, teamDomain: TEAM_DOMAIN, expectedAud: EXPECTED_AUD }),
    ).resolves.toEqual({ email: 'admin@vibestage.test' });
    expect(fetchFn).toHaveBeenCalledTimes(1);

    // Gọi lặp kid lạ trong cửa sổ cooldown KHÔNG được bắn thêm subrequest JWKS.
    const tokenSpam = await signJwt(keyV2.privateKey, { alg: 'RS256', kid: 'kid-random' }, BASE_CLAIMS);
    await expectInvalidAccessJwt(
      verifier.verify({ token: tokenSpam, teamDomain: TEAM_DOMAIN, expectedAud: EXPECTED_AUD }),
    );
    expect(fetchFn).toHaveBeenCalledTimes(1);

    // Qua thời gian cooldown: xoay khóa sang kid-v2 được phép refetch đúng 1 lần.
    currentKeys = [keyV1.publicJwk, keyV2.publicJwk];
    currentTimeMs += 31_000;
    const tokenV2 = await signJwt(keyV2.privateKey, { alg: 'RS256', kid: 'kid-v2' }, BASE_CLAIMS);
    await expect(
      verifier.verify({ token: tokenV2, teamDomain: TEAM_DOMAIN, expectedAud: EXPECTED_AUD }),
    ).resolves.toEqual({ email: 'admin@vibestage.test' });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('tải lại JWKS sau khi cache hết TTL và không cache bộ khóa rỗng / khóa RSA yếu', async () => {
    const keyStrong = await generateRsaKeyPair('kid-ttl', 2048);
    const keyWeak = await generateRsaKeyPair('kid-weak', 1024);
    let currentTimeMs = BASE_NOW_MS;
    let payload: Record<string, unknown> = { keys: [] };
    const fetchFn = vi.fn<typeof fetch>(async () => Response.json(payload));
    const verifier = createCfAccessJwtVerifier({ fetchFn, cacheTtlMs: 5_000, now: () => currentTimeMs });

    const strongToken = await signJwt(keyStrong.privateKey, { alg: 'RS256', kid: 'kid-ttl' }, BASE_CLAIMS);
    await expectInvalidAccessJwt(
      verifier.verify({ token: strongToken, teamDomain: TEAM_DOMAIN, expectedAud: EXPECTED_AUD }),
    );
    expect(fetchFn).toHaveBeenCalledTimes(1);

    payload = { keys: [keyStrong.publicJwk, keyWeak.publicJwk] };
    await verifier.verify({ token: strongToken, teamDomain: TEAM_DOMAIN, expectedAud: EXPECTED_AUD });
    expect(fetchFn).toHaveBeenCalledTimes(2);

    const weakToken = await signJwt(keyWeak.privateKey, { alg: 'RS256', kid: 'kid-weak' }, BASE_CLAIMS);
    await expectInvalidAccessJwt(
      verifier.verify({ token: weakToken, teamDomain: TEAM_DOMAIN, expectedAud: EXPECTED_AUD }),
    );

    currentTimeMs += 6_000;
    await verifier.verify({ token: strongToken, teamDomain: TEAM_DOMAIN, expectedAud: EXPECTED_AUD });
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it('từ chối 401 với chữ ký/alg/crit/size/claim/email sai và kiểm claim trước khi gọi JWKS', async () => {
    const keyGood = await generateRsaKeyPair('kid-good');
    const keyWrong = await generateRsaKeyPair('kid-wrong');
    const fetchFn = vi.fn<typeof fetch>(async () => Response.json({ keys: [keyGood.publicJwk] }));
    const verifier = createCfAccessJwtVerifier({ fetchFn, now: () => BASE_NOW_MS });

    const failBeforeNetwork = await Promise.all([
      Promise.resolve('not-a-jwt'),
      Promise.resolve('a.b'),
      Promise.resolve(`${'a'.repeat(16_400)}.b.c`),
      signJwt(keyGood.privateKey, { alg: 'HS256', kid: 'kid-good' }, BASE_CLAIMS),
      signJwt(keyGood.privateKey, { alg: 'RS256', kid: 'kid-good', crit: ['exp'] }, BASE_CLAIMS),
      signJwt(keyGood.privateKey, { alg: 'RS256', kid: '' }, BASE_CLAIMS),
      signJwt(keyGood.privateKey, { alg: 'RS256', kid: 'kid-good' }, { ...BASE_CLAIMS, exp: BASE_NOW_SEC }),
      signJwt(
        keyGood.privateKey,
        { alg: 'RS256', kid: 'kid-good' },
        { ...BASE_CLAIMS, nbf: BASE_NOW_SEC + 5 },
      ),
      signJwt(
        keyGood.privateKey,
        { alg: 'RS256', kid: 'kid-good' },
        { ...BASE_CLAIMS, iss: 'https://evil.example' },
      ),
      signJwt(
        keyGood.privateKey,
        { alg: 'RS256', kid: 'kid-good' },
        { ...BASE_CLAIMS, aud: [EXPECTED_AUD, 123] },
      ),
      signJwt(keyGood.privateKey, { alg: 'RS256', kid: 'kid-good' }, { ...BASE_CLAIMS, email: 'a,b@c.com' }),
      signJwt(keyGood.privateKey, { alg: 'RS256', kid: 'kid-good' }, { ...BASE_CLAIMS, email: 'admin@' }),
    ]);

    for (const token of failBeforeNetwork) {
      await expectInvalidAccessJwt(
        verifier.verify({ token, teamDomain: TEAM_DOMAIN, expectedAud: EXPECTED_AUD }),
      );
    }
    expect(fetchFn).not.toHaveBeenCalled();

    const wrongSig = await signJwt(keyWrong.privateKey, { alg: 'RS256', kid: 'kid-good' }, BASE_CLAIMS);
    await expectInvalidAccessJwt(
      verifier.verify({ token: wrongSig, teamDomain: TEAM_DOMAIN, expectedAud: EXPECTED_AUD }),
    );
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('chặn SSRF hostname/port, placeholder -pending-access-aud (0 lần fetch) và lỗi JWKS upstream', async () => {
    const keyV1 = await generateRsaKeyPair('kid-cfg');
    const token = await signJwt(keyV1.privateKey, { alg: 'RS256', kid: 'kid-cfg' }, BASE_CLAIMS);
    const failingFetch = vi.fn<typeof fetch>(async () => new Response('upstream error', { status: 500 }));
    const verifier = createCfAccessJwtVerifier({ fetchFn: failingFetch, now: () => BASE_NOW_MS });

    const invalidConfigs: Array<[string, string]> = [
      ['http://toniboy.cloudflareaccess.com', EXPECTED_AUD],
      ['https://evil.example', EXPECTED_AUD],
      [`${TEAM_DOMAIN}:8443`, EXPECTED_AUD],
      [`${TEAM_DOMAIN}/extra`, EXPECTED_AUD],
      [TEAM_DOMAIN, 'sit-pending-access-aud'],
      [TEAM_DOMAIN, '   '],
    ];
    for (const [teamDomain, expectedAud] of invalidConfigs) {
      await expectInvalidAccessJwt(verifier.verify({ token, teamDomain, expectedAud }));
    }
    expect(failingFetch).not.toHaveBeenCalled();

    await expectInvalidAccessJwt(
      verifier.verify({ token, teamDomain: TEAM_DOMAIN, expectedAud: EXPECTED_AUD }),
    );
    expect(failingFetch).toHaveBeenCalledTimes(1);
  });
});
