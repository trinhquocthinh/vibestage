/// <reference types="@cloudflare/vitest-plugin/types" />
import { OpenAPIHono } from '@hono/zod-openapi';
import { applyD1Migrations, env, SELF } from 'cloudflare:test';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiBindings } from '../../src/features/health/presentation/healthRoutes.js';
import { createCfAccessJwtVerifier } from '../../src/features/auth/infrastructure/cfAccessJwtVerifier.js';
import { createAdminAuthMiddleware } from '../../src/shared/middleware/adminAuth.js';
import { apiErrorHandler } from '../../src/shared/middleware/errorHandler.js';

interface TestEnvWithMigrations extends Env {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
}

const ORIGIN = 'http://localhost:5173';
const TEAM_DOMAIN = 'https://toniboy.cloudflareaccess.com';
const CERTS_URL = `${TEAM_DOMAIN}/cdn-cgi/access/certs`;
const EXPECTED_AUD = 'local-dev-aud';
const KEY_ID = 'itest-admin-kid-1';

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/gu, '-').replace(/\//gu, '_').replace(/=+$/u, '');
}

function encodeJsonBase64Url(value: unknown): string {
  return toBase64Url(new TextEncoder().encode(JSON.stringify(value)));
}

async function signAccessJwt(privateKey: CryptoKey, email: string): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  const headerB64 = encodeJsonBase64Url({ alg: 'RS256', kid: KEY_ID, typ: 'JWT' });
  const payloadB64 = encodeJsonBase64Url({
    iss: TEAM_DOMAIN,
    aud: [EXPECTED_AUD],
    exp: nowSec + 300,
    nbf: nowSec - 10,
    email,
  });
  const signature = await crypto.subtle.sign(
    { name: 'RSASSA-PKCS1-v1_5' },
    privateKey,
    new TextEncoder().encode(`${headerB64}.${payloadB64}`),
  );
  return `${headerB64}.${payloadB64}.${toBase64Url(new Uint8Array(signature))}`;
}

async function seedRegularUserSession(userKey: string): Promise<string> {
  const res = await SELF.fetch(`${ORIGIN}/api/v1/dev/seed-session`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN },
    body: JSON.stringify({ userKey, plan: 'free' }),
  });
  expect(res.status).toBe(200);
  return (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
}

describe('Admin Cloudflare Access Middleware Integration (E5-S1-T1, TC-052, TC-067)', () => {
  const originalFetch = globalThis.fetch;
  let privateKey: CryptoKey;
  let publicJwk: JsonWebKey & { readonly kid: string };

  beforeAll(async () => {
    const testEnv = env as TestEnvWithMigrations;
    await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS);

    const pair = (await crypto.subtle.generateKey(
      {
        name: 'RSASSA-PKCS1-v1_5',
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: 'SHA-256',
      },
      true,
      ['sign', 'verify'],
    )) as CryptoKeyPair;
    privateKey = pair.privateKey;
    const exported = (await crypto.subtle.exportKey('jwk', pair.publicKey)) as JsonWebKey;
    publicJwk = { ...exported, kid: KEY_ID, alg: 'RS256', use: 'sig' };
  });

  beforeEach(() => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url === CERTS_URL) {
        return Response.json({ keys: [publicJwk] });
      }
      return originalFetch(input, init);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('TC-067(a): GET /api/v1/admin/abuse-reports không có header/cookie trả 401 ERR_ACCESS_JWT_INVALID và no-store', async () => {
    const res = await SELF.fetch(`${ORIGIN}/api/v1/admin/abuse-reports`);
    expect(res.status).toBe(401);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('ERR_ACCESS_JWT_INVALID');
  });

  it('TC-067(b): GET /api/v1/admin/abuse-reports với JWT Access hợp lệ nhưng email ngoài ADMIN_EMAILS trả 403 ERR_FORBIDDEN_ADMIN_ONLY', async () => {
    const jwt = await signAccessJwt(privateKey, 'not-admin@vibestage.test');
    const res = await SELF.fetch(`${ORIGIN}/api/v1/admin/abuse-reports`, {
      headers: { 'Cf-Access-Jwt-Assertion': jwt },
    });
    expect(res.status).toBe(403);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('ERR_FORBIDDEN_ADMIN_ONLY');
  });

  it('TC-052 & TC-067(c): người dùng chỉ có cookie phiên vs_session gọi GET/POST /api/v1/admin/* bị chặn 403 ERR_FORBIDDEN_ADMIN_ONLY', async () => {
    const sessionCookie = await seedRegularUserSession('e5s1t1_regular_user');

    const getRes = await SELF.fetch(`${ORIGIN}/api/v1/admin/abuse-reports`, {
      headers: { cookie: sessionCookie },
    });
    expect(getRes.status).toBe(403);
    expect(getRes.headers.get('cache-control')).toBe('no-store');
    expect(((await getRes.json()) as { error: { code: string } }).error.code).toBe(
      'ERR_FORBIDDEN_ADMIN_ONLY',
    );

    const postRes = await SELF.fetch(`${ORIGIN}/api/v1/admin/abuse-reports/rep_1/resolve`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: sessionCookie,
        origin: ORIGIN,
        'sec-fetch-site': 'same-origin',
      },
      body: JSON.stringify({ action: 'dismiss' }),
    });
    expect(postRes.status).toBe(403);
    expect(postRes.headers.get('cache-control')).toBe('no-store');
    expect(((await postRes.json()) as { error: { code: string } }).error.code).toBe(
      'ERR_FORBIDDEN_ADMIN_ONLY',
    );

    // Khóa hành vi phối hợp createCsrfOriginGuard + adminAuth khi POST không gửi Origin:
    const postNoOriginUser = await SELF.fetch(`${ORIGIN}/api/v1/admin/abuse-reports/rep_1/resolve`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: sessionCookie },
      body: JSON.stringify({ action: 'dismiss' }),
    });
    expect(postNoOriginUser.status).toBe(403);
    expect(((await postNoOriginUser.json()) as { error: { code: string } }).error.code).toBe(
      'ERR_FORBIDDEN_ADMIN_ONLY',
    );

    const postNoOriginAnon = await SELF.fetch(`${ORIGIN}/api/v1/admin/abuse-reports/rep_1/resolve`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'dismiss' }),
    });
    expect(postNoOriginAnon.status).toBe(401);
    expect(((await postNoOriginAnon.json()) as { error: { code: string } }).error.code).toBe(
      'ERR_ACCESS_JWT_INVALID',
    );
  });

  it('admin hợp lệ với Cf-Access-Jwt-Assertion RS256 và email trong ADMIN_EMAILS đi qua adminAuth và gắn c.var.admin', async () => {
    const jwt = await signAccessJwt(privateKey, 'Admin@VibeStage.Test');

    // Trên worker thật, route /api/v1/admin/abuse-reports được cài ở E5-S1-T2 nên qua được middleware sẽ gặp 404 ERR_NOT_FOUND.
    const workerRes = await SELF.fetch(`${ORIGIN}/api/v1/admin/abuse-reports`, {
      headers: { 'Cf-Access-Jwt-Assertion': jwt },
    });
    expect(workerRes.status).toBe(404);
    expect(workerRes.headers.get('cache-control')).toBe('no-store');
    expect(((await workerRes.json()) as { error: { code: string } }).error.code).toBe('ERR_NOT_FOUND');

    // Kiểm tra trực tiếp c.var.admin được gắn email chuẩn hóa khi đi qua middleware với env Miniflare thật.
    const probeApp = new OpenAPIHono<ApiBindings>();
    probeApp.onError(apiErrorHandler);
    probeApp.use('/api/v1/admin/*', createAdminAuthMiddleware(createCfAccessJwtVerifier()));
    probeApp.get('/api/v1/admin/probe', (c) => c.json({ admin: c.get('admin') }, 200));

    const headerProbeRes = await probeApp.fetch(
      new Request(`${ORIGIN}/api/v1/admin/probe`, {
        headers: { 'Cf-Access-Jwt-Assertion': jwt },
      }),
      env,
    );
    expect(headerProbeRes.status).toBe(200);
    expect(headerProbeRes.headers.get('cache-control')).toBe('no-store');
    expect(await headerProbeRes.json()).toEqual({ admin: { email: 'admin@vibestage.test' } });

    const cookieProbeRes = await probeApp.fetch(
      new Request(`${ORIGIN}/api/v1/admin/probe`, {
        headers: { cookie: `CF_Authorization=${jwt}` },
      }),
      env,
    );
    expect(cookieProbeRes.status).toBe(200);
    expect(await cookieProbeRes.json()).toEqual({ admin: { email: 'admin@vibestage.test' } });
  });
});
