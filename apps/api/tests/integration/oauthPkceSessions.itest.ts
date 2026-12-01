/// <reference types="@cloudflare/vitest-plugin/types" />
import { applyD1Migrations, env, SELF } from 'cloudflare:test';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../../src/app.js';
import { sha256Hex } from '../../src/shared/utils/crypto/hmacSign.js';

interface TestEnvWithMigrations extends Env {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
}

const ORIGIN = 'http://localhost:5173';
const SIT_ORIGIN = 'https://vibestage-sit.toniboy.io.vn';
const TILT_PARAMS = {
  headline: 'Hi',
  roleTag: 'BUILDER',
  accentColor: '#FF5500',
  lightIntensity: 0.8,
  tiltDepth: 0.7,
};

function getSetCookies(res: Response): string[] {
  return (
    (res.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie?.() ??
    [res.headers.get('set-cookie')].filter((v): v is string => Boolean(v))
  );
}

function extractCookie(setCookies: string[], name: string): string | null {
  for (const header of setCookies) {
    const first = header.split(';')[0]?.trim() ?? '';
    if (first.startsWith(`${name}=`)) return first;
  }
  return null;
}

describe('OAuth PKCE & D1 Sessions Integration (E3-S1-T1, TS §5.1)', () => {
  const originalFetch = globalThis.fetch;
  let capturedGoogleCodeVerifier: string | null = null;
  let mockProfile = { sub: 'gh_1001', email: 'active@vibestage.test', verified: true };

  beforeAll(async () => {
    const testEnv = env as TestEnvWithMigrations;
    await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS);
  });

  beforeEach(async () => {
    capturedGoogleCodeVerifier = null;
    mockProfile = { sub: 'gh_1001', email: 'active@vibestage.test', verified: true };
    await env.DB.batch([
      env.DB.prepare('DELETE FROM sessions'),
      env.DB.prepare('DELETE FROM oauth_identities'),
      env.DB.prepare('DELETE FROM blocked_identities'),
      env.DB.prepare('DELETE FROM users'),
    ]);

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const req = input instanceof Request ? input : new Request(String(input), init);
      if (req.url === 'https://github.com/login/oauth/access_token') {
        return Response.json({
          access_token: 'gh_tok_1',
          token_type: 'bearer',
          scope: 'read:user,user:email',
        });
      }
      if (req.url === 'https://api.github.com/user') {
        return Response.json({
          id: Number(mockProfile.sub.replace(/\D/g, '')) || 1001,
          name: 'Active',
          avatar_url: null,
        });
      }
      if (req.url === 'https://api.github.com/user/emails') {
        return Response.json([{ email: mockProfile.email, primary: true, verified: mockProfile.verified }]);
      }
      if (req.url === 'https://oauth2.googleapis.com/token') {
        const verifier = (await req.clone().formData()).get('code_verifier');
        capturedGoogleCodeVerifier = typeof verifier === 'string' ? verifier : null;
        return Response.json({ access_token: 'gg_tok_1', token_type: 'Bearer', expires_in: 3600 });
      }
      if (req.url === 'https://openidconnect.googleapis.com/v1/userinfo') {
        return Response.json({
          sub: mockProfile.sub,
          email: mockProfile.email,
          email_verified: mockProfile.verified,
          name: 'Google Member',
          picture: null,
        });
      }
      return originalFetch(input, init);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('GitHub OAuth start rỗng body + callback cho user active ghi SHA-256 vào sessions, trượt hạn và logout xóa D1', async () => {
    const now = new Date().toISOString();
    await env.DB.prepare(
      `INSERT INTO users (id, email, display_name, subscription_plan, account_status, preferred_locale, accepted_terms_at, created_at, updated_at)
       VALUES ('usr_active', 'active@vibestage.test', 'Active', 'free', 'active', 'en', ?, ?, ?)`,
    )
      .bind(now, now, now)
      .run();
    await env.DB.prepare(
      `INSERT INTO oauth_identities (id, user_id, provider, provider_subject, created_at) VALUES ('oid_1', 'usr_active', 'github', '1001', ?)`,
    )
      .bind(now)
      .run();

    const startRes = await SELF.fetch(`${ORIGIN}/api/v1/auth/oauth/github/start`, { method: 'POST' });
    expect(startRes.status).toBe(200);
    const state = new URL(
      ((await startRes.json()) as { authorizeUrl: string }).authorizeUrl,
    ).searchParams.get('state')!;
    const stateCookie = extractCookie(getSetCookies(startRes), 'vs_oauth_state')!;

    const cbRes = await SELF.fetch(`${ORIGIN}/api/v1/auth/oauth/github/callback?code=c1&state=${state}`, {
      headers: { cookie: stateCookie },
      redirect: 'manual',
    });
    expect(cbRes.status).toBe(302);
    expect(cbRes.headers.get('location')).toBe(`${ORIGIN}/`);
    const setCookies = getSetCookies(cbRes);
    const sessionHeader = setCookies.find((h) => h.startsWith('vs_session='));
    expect(sessionHeader).toContain('HttpOnly');
    expect(sessionHeader).toContain('SameSite=Lax');

    const rawSession = extractCookie(setCookies, 'vs_session')!.slice('vs_session='.length);
    const row = await env.DB.prepare('SELECT user_id, token_hash, expires_at FROM sessions LIMIT 1').first<{
      user_id: string;
      token_hash: string;
      expires_at: string;
    }>();
    expect(row?.user_id).toBe('usr_active');
    expect(row?.token_hash).toBe(await sha256Hex(rawSession));
    expect(row?.token_hash).not.toBe(rawSession);

    const nearExpiry = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();
    await env.DB.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?')
      .bind(nearExpiry, row!.token_hash)
      .run();

    const sceneRes = await SELF.fetch(`${ORIGIN}/api/v1/scenes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: `vs_session=${rawSession}` },
      body: JSON.stringify({ presetId: 'preset_3d_tilt', title: 'My Card', parameters: TILT_PARAMS }),
    });
    expect(sceneRes.status).toBe(201);

    const extended = await env.DB.prepare('SELECT expires_at FROM sessions WHERE token_hash = ?')
      .bind(row!.token_hash)
      .first<{ expires_at: string }>();
    expect(Date.parse(extended!.expires_at)).toBeGreaterThan(Date.now() + 25 * 24 * 60 * 60 * 1000);

    const logoutRes = await SELF.fetch(`${ORIGIN}/api/v1/auth/logout`, {
      method: 'POST',
      headers: { cookie: `vs_session=${rawSession}`, origin: ORIGIN },
    });
    expect(logoutRes.status).toBe(204);
    expect(getSetCookies(logoutRes).join(';')).toContain('Max-Age=0');
    expect(await env.DB.prepare('SELECT count(*) as c FROM sessions').first<{ c: number }>()).toEqual({
      c: 0,
    });

    const secondLogout = await SELF.fetch(`${ORIGIN}/api/v1/auth/logout`, {
      method: 'POST',
      headers: { cookie: `vs_session=${rawSession}`, origin: ORIGIN },
    });
    expect(secondLogout.status).toBe(401);
  });

  it('Google OAuth PKCE gửi code_challenge S256, đổi code_verifier và gắn pending cookie cho người dùng mới', async () => {
    mockProfile = { sub: 'gg_new_99', email: 'newcomer@vibestage.test', verified: true };
    const startRes = await SELF.fetch(`${ORIGIN}/api/v1/auth/oauth/google/start`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN },
      body: JSON.stringify({ redirectAfterLogin: '/studio/preset_3d_tilt' }),
    });
    expect(startRes.status).toBe(200);
    const authUrl = new URL(((await startRes.json()) as { authorizeUrl: string }).authorizeUrl);
    expect(authUrl.searchParams.get('code_challenge_method')).toBe('S256');
    expect(authUrl.searchParams.get('code_challenge')).toBeTruthy();

    const stateCookie = extractCookie(getSetCookies(startRes), 'vs_oauth_state')!;
    const cbRes = await SELF.fetch(
      `${ORIGIN}/api/v1/auth/oauth/google/callback?code=g_code&state=${authUrl.searchParams.get('state')}`,
      { headers: { cookie: stateCookie }, redirect: 'manual' },
    );
    expect(capturedGoogleCodeVerifier).toBeTruthy();
    expect(cbRes.status).toBe(302);
    expect(cbRes.headers.get('location')).toBe(`${ORIGIN}/onboarding/terms?next=%2Fstudio%2Fpreset_3d_tilt`);
    expect(extractCookie(getSetCookies(cbRes), 'vs_pending_oauth')).toBeTruthy();
    expect(await env.DB.prepare('SELECT count(*) as c FROM users').first<{ c: number }>()).toEqual({ c: 0 });
  });

  it('chặn state giả, hủy OAuth, email chưa verified, blocked_identities, cross-site CSRF và thiếu secret trên sit', async () => {
    const startRes = await SELF.fetch(`${ORIGIN}/api/v1/auth/oauth/github/start`, { method: 'POST' });
    const state = new URL(
      ((await startRes.json()) as { authorizeUrl: string }).authorizeUrl,
    ).searchParams.get('state')!;
    const stateCookie = extractCookie(getSetCookies(startRes), 'vs_oauth_state')!;

    const fetchCb = (qs: string, cookie?: string) =>
      SELF.fetch(`${ORIGIN}/api/v1/auth/oauth/github/callback?${qs}`, {
        headers: cookie ? { cookie } : {},
        redirect: 'manual',
      });

    const badState = await fetchCb('code=c1&state=tampered', stateCookie);
    expect(badState.headers.get('location')).toBe(`${ORIGIN}/login?error=ERR_BAD_REQUEST`);

    const cancelled = await fetchCb('error=access_denied');
    expect(cancelled.headers.get('location')).toBe(`${ORIGIN}/login?error=oauth_cancelled`);

    mockProfile = { sub: '1002', email: 'unverified@vibestage.test', verified: false };
    const unverifiedRes = await fetchCb(`code=c1&state=${state}`, stateCookie);
    expect(unverifiedRes.headers.get('location')).toBe(`${ORIGIN}/login?error=ERR_BAD_REQUEST`);

    const subjectHash = await sha256Hex('1003');
    await env.DB.prepare(
      `INSERT INTO blocked_identities (provider, provider_subject_hash, reason, blocked_at) VALUES ('github', ?, 'abuse', ?)`,
    )
      .bind(subjectHash, new Date().toISOString())
      .run();
    mockProfile = { sub: '1003', email: 'banned@vibestage.test', verified: true };
    const blockedRes = await fetchCb(`code=c1&state=${state}`, stateCookie);
    expect(blockedRes.headers.get('location')).toBe(`${ORIGIN}/login?error=ERR_ACCOUNT_SUSPENDED`);

    for (const site of ['cross-site', 'same-site']) {
      const res = await SELF.fetch(`${ORIGIN}/api/v1/auth/oauth/github/start`, {
        method: 'POST',
        headers: { 'sec-fetch-site': site },
      });
      expect(res.status).toBe(403);
    }

    const app = createApiApp();
    const sitReq = () =>
      new Request(`${SIT_ORIGIN}/api/v1/auth/oauth/github/start`, {
        method: 'POST',
        headers: { origin: SIT_ORIGIN },
      });
    const sitStartRes = await app.fetch(sitReq(), {
      ...env,
      ENVIRONMENT: 'sit',
      APP_PUBLIC_ORIGIN: SIT_ORIGIN,
      SESSION_HMAC_SECRET: 'sit-session-secret-0123456789abcdef',
      GITHUB_CLIENT_ID: 'sit-gh-id',
      GITHUB_CLIENT_SECRET: 'sit-gh-secret',
    } as unknown as Env);
    expect(sitStartRes.status).toBe(200);
    expect(getSetCookies(sitStartRes)[0]).toContain('; Secure');

    const noSecretRes = await app.fetch(sitReq(), {
      ...env,
      ENVIRONMENT: 'sit',
      APP_PUBLIC_ORIGIN: SIT_ORIGIN,
    } as unknown as Env);
    expect(noSecretRes.status).toBe(500);
    expect(((await noSecretRes.json()) as { error: { code: string } }).error.code).toBe('ERR_INTERNAL');
  });
});
