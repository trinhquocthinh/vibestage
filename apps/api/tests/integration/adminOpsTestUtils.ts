/// <reference types="@cloudflare/vitest-plugin/types" />
import { env, SELF } from 'cloudflare:test';
import { expect } from 'vitest';

export const ADMIN_TEST_ORIGIN = 'http://localhost:5173';
const TEAM_DOMAIN = 'https://toniboy.cloudflareaccess.com';
const ADMIN_CERTS_URL = `${TEAM_DOMAIN}/cdn-cgi/access/certs`;
const KEY_ID = 'itest-admin-ops-kid-1';
const PARAMS_JSON = JSON.stringify({ headline: 'Admin Ops', accentColor: '#FF5500' });

export async function resetAdminOpsTables(): Promise<void> {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM admin_audit_log'),
    env.DB.prepare('DELETE FROM revoked_handles'),
    env.DB.prepare('DELETE FROM blocked_identities'),
    env.DB.prepare('DELETE FROM daily_export_quotas'),
    env.DB.prepare('DELETE FROM product_events'),
    env.DB.prepare("UPDATE quota_policies SET max_daily_social_exports = 5 WHERE plan = 'free'"),
  ]);
}

export function createAdminOpsFetchMock(
  publicJwk: JsonWebKey & { readonly kid: string },
  victimGithubId: number,
  originalFetch: typeof fetch,
): typeof fetch {
  return async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url === ADMIN_CERTS_URL) return Response.json({ keys: [publicJwk] });
    if (url === 'https://github.com/login/oauth/access_token') {
      return Response.json({
        access_token: 'gh_susp_tok',
        token_type: 'bearer',
        scope: 'read:user,user:email',
      });
    }
    if (url === 'https://api.github.com/user') {
      return Response.json({ id: victimGithubId, name: 'Suspended User', avatar_url: null });
    }
    if (url === 'https://api.github.com/user/emails') {
      return Response.json([{ email: 'victim@vibestage.test', primary: true, verified: true }]);
    }
    return originalFetch(input, init);
  };
}

const toB64Url = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b))
    .replace(/\+/gu, '-')
    .replace(/\//gu, '_')
    .replace(/=+$/u, '');
const encJson = (v: unknown) => toB64Url(new TextEncoder().encode(JSON.stringify(v)));

export async function generateAdminTestKeys(): Promise<{
  privateKey: CryptoKey;
  publicJwk: JsonWebKey & { readonly kid: string };
}> {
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
  const exported = (await crypto.subtle.exportKey('jwk', pair.publicKey)) as JsonWebKey;
  return { privateKey: pair.privateKey, publicJwk: { ...exported, kid: KEY_ID, alg: 'RS256', use: 'sig' } };
}

export async function signAdminTestJwt(privateKey: CryptoKey): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  const head = encJson({ alg: 'RS256', kid: KEY_ID, typ: 'JWT' });
  const body = encJson({
    iss: TEAM_DOMAIN,
    aud: ['local-dev-aud'],
    exp: nowSec + 300,
    nbf: nowSec - 10,
    email: 'admin@vibestage.test',
  });
  const sig = await crypto.subtle.sign(
    { name: 'RSASSA-PKCS1-v1_5' },
    privateKey,
    new TextEncoder().encode(`${head}.${body}`),
  );
  return `${head}.${body}.${toB64Url(new Uint8Array(sig))}`;
}

export function sendAdminTestJson(
  path: string,
  method: 'POST' | 'PUT' | 'PATCH',
  body: unknown,
  hdrs: Record<string, string> = {},
) {
  return SELF.fetch(`${ADMIN_TEST_ORIGIN}${path}`, {
    method,
    headers: { 'content-type': 'application/json', origin: ADMIN_TEST_ORIGIN, ...hdrs },
    body: JSON.stringify(body),
  });
}

export async function seedAdminTestMember(
  userKey: string,
  handle: string,
  status: 'published' | 'suspended' = 'published',
  githubId?: number,
) {
  const seedRes = await sendAdminTestJson('/api/v1/dev/seed-session', 'POST', { userKey, plan: 'free' });
  expect(seedRes.status).toBe(200);
  const cookie = (seedRes.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  const userId = ((await seedRes.json()) as { user: { id: string } }).user.id;
  const sceneId = `scn_${userKey}`;
  const profileId = `prf_${userKey}`;
  const nowIso = '2026-12-03T08:00:00.000Z';
  const providerSubject = githubId ? String(githubId) : `gh_sub_${userKey}`;

  await env.DB.batch([
    env.DB.prepare(
      "INSERT OR REPLACE INTO oauth_identities (id, user_id, provider, provider_subject, created_at) VALUES (?, ?, 'github', ?, ?)",
    ).bind(`oid_${userKey}`, userId, providerSubject, nowIso),
    env.DB.prepare(
      "INSERT OR REPLACE INTO scenes (id, owner_id, preset_id, schema_version, title, parameters_json, status, remix_count, created_at, updated_at) VALUES (?, ?, 'preset_3d_tilt', 1, ?, ?, ?, 0, ?, ?)",
    ).bind(sceneId, userId, `Scene ${handle}`, PARAMS_JSON, status, nowIso, nowIso),
    env.DB.prepare(
      'INSERT OR REPLACE INTO stage_profiles (id, owner_id, handle, display_name, status, view_count, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
    ).bind(profileId, userId, handle, `Creator ${handle}`, status, nowIso, nowIso),
    env.DB.prepare(
      "INSERT OR REPLACE INTO stage_blocks (id, profile_id, scene_id, grid_span, order_index, status, created_at) VALUES (?, ?, ?, '1x1', 0, 'published', ?)",
    ).bind(`blk_${userKey}`, profileId, sceneId, nowIso),
  ]);
  return { cookie, userId, sceneId, profileId, handle, providerSubject };
}

export async function attemptGitHubOAuthCallback(): Promise<Response> {
  const startRes = await SELF.fetch(`${ADMIN_TEST_ORIGIN}/api/v1/auth/oauth/github/start`, {
    method: 'POST',
    headers: { origin: ADMIN_TEST_ORIGIN },
  });
  expect(startRes.status).toBe(200);
  const { authorizeUrl } = (await startRes.json()) as { authorizeUrl: string };
  const state = new URL(authorizeUrl).searchParams.get('state') ?? '';
  const setCookies =
    (startRes.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie?.() ??
    [startRes.headers.get('set-cookie')].filter((v): v is string => Boolean(v));
  const stateCookie =
    setCookies.map((h) => h.split(';')[0]?.trim() ?? '').find((c) => c.startsWith('vs_oauth_state=')) ?? '';
  return SELF.fetch(`${ADMIN_TEST_ORIGIN}/api/v1/auth/oauth/github/callback?code=c_susp&state=${state}`, {
    headers: { cookie: stateCookie },
    redirect: 'manual',
  });
}
