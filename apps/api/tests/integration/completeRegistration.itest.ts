/// <reference types="@cloudflare/vitest-plugin/types" />
import { applyD1Migrations, env, SELF } from 'cloudflare:test';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { signSignedToken, sha256Hex } from '../../src/shared/utils/crypto/hmacSign.js';

interface TestEnvWithMigrations extends Env {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
}

const ORIGIN = 'http://localhost:5173';
const LOCAL_SECRET = 'vibestage-local-dev-session-hmac-secret-do-not-use-0001';
const VALID_TILT_PARAMS = {
  headline: 'Guest Launch',
  roleTag: 'BUILDER',
  accentColor: '#FF5500',
  lightIntensity: 0.85,
  tiltDepth: 0.6,
};
const VALID_CUBE_PARAMS = {
  primaryTitle: 'PRO LAUNCH',
  secondaryMetric: '99.98% UPTIME',
  topBadge: 'BUILD 04',
  accentColor: '#FF5500',
  rimGlow: 0.8,
  spinSpeed: 0.75,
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

async function signPendingCookie(subject: string, email: string): Promise<string> {
  const token = await signSignedToken(
    LOCAL_SECRET,
    'vibestage:pending-oauth:v1',
    JSON.stringify({
      provider: 'github',
      providerSubject: subject,
      email,
      displayName: 'Minh Studio',
      avatarUrl: null,
      redirectAfterLogin: '/studio/preset_3d_tilt',
      expiresAtMs: Date.now() + 600_000,
    }),
  );
  return `vs_pending_oauth=${token}`;
}

describe('Complete Registration & Auth Session Integration (E3-S1-T2a, TC-006..008, TC-063)', () => {
  beforeAll(async () => {
    const testEnv = env as TestEnvWithMigrations;
    await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS);
  });

  beforeEach(async () => {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM scenes'),
      env.DB.prepare('DELETE FROM sessions'),
      env.DB.prepare('DELETE FROM oauth_identities'),
      env.DB.prepare('DELETE FROM blocked_identities'),
      env.DB.prepare('DELETE FROM product_events'),
      env.DB.prepare('DELETE FROM users'),
    ]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('TC-006, TC-007 & TC-063: chặn thiếu đồng ý, giữ pending cookie rồi hoàn tất tạo user free + draft + signup_source bất biến', async () => {
    const eventRes = await SELF.fetch(`${ORIGIN}/api/v1/events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        events: [
          {
            name: 'preset_opened',
            occurredAtMs: Date.now() - 5000,
            props: { presetId: 'preset_3d_tilt', ref: 'remix' },
          },
        ],
      }),
    });
    expect(eventRes.status).toBe(202);
    const midCookie = extractCookie(getSetCookies(eventRes), 'vs_mid')!;
    const pendingCookie = await signPendingCookie('gh_t2_1', 'minh@studio.example');

    const sessionPending = await SELF.fetch(`${ORIGIN}/api/v1/auth/session`, {
      headers: { cookie: pendingCookie },
    });
    expect(sessionPending.status).toBe(200);
    expect(await sessionPending.json()).toMatchObject({
      authenticated: false,
      user: null,
      pendingRegistration: { provider: 'github', email: 'minh@studio.example' },
    });

    const rejectedRes = await SELF.fetch(`${ORIGIN}/api/v1/auth/complete-registration`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: ORIGIN,
        cookie: `${pendingCookie}; ${midCookie}`,
      },
      body: JSON.stringify({
        acceptedTerms: false,
        transientDraft: { presetId: 'preset_3d_tilt', title: 'Draft Kept', parameters: VALID_TILT_PARAMS },
      }),
    });
    expect(rejectedRes.status).toBe(422);
    expect(((await rejectedRes.json()) as { error: { code: string } }).error.code).toBe(
      'ERR_TERMS_NOT_ACCEPTED',
    );
    expect(await env.DB.prepare('SELECT count(*) as c FROM users').first<{ c: number }>()).toEqual({ c: 0 });
    expect(
      getSetCookies(rejectedRes).some((h) => h.startsWith('vs_pending_oauth=') && h.includes('Max-Age=0')),
    ).toBe(false);

    const okRes = await SELF.fetch(`${ORIGIN}/api/v1/auth/complete-registration`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: ORIGIN,
        cookie: `${pendingCookie}; ${midCookie}`,
      },
      body: JSON.stringify({
        acceptedTerms: true,
        transientDraft: { presetId: 'preset_3d_tilt', title: 'Draft Kept', parameters: VALID_TILT_PARAMS },
      }),
    });
    expect(okRes.status).toBe(200);
    const body = (await okRes.json()) as {
      user: { id: string; subscriptionPlan: string };
      promotedScene: { id: string; status: string; parameters: Record<string, unknown> } | null;
    };
    expect(body.user.subscriptionPlan).toBe('free');
    expect(body.promotedScene?.status).toBe('draft');
    expect(body.promotedScene?.parameters).toEqual(VALID_TILT_PARAMS);

    const cookies = getSetCookies(okRes);
    const sessionCookie = extractCookie(cookies, 'vs_session')!;
    expect(sessionCookie).toBeTruthy();
    expect(cookies.some((h) => h.startsWith('vs_pending_oauth=') && h.includes('Max-Age=0'))).toBe(true);

    const secondEvent = await SELF.fetch(`${ORIGIN}/api/v1/events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: `${sessionCookie}; ${midCookie}` },
      body: JSON.stringify({
        events: [
          {
            name: 'scene_saved',
            occurredAtMs: Date.now(),
            props: { presetId: 'preset_3d_tilt', ref: 'direct' },
          },
        ],
      }),
    });
    expect(secondEvent.status).toBe(202);

    const userRow = await env.DB.prepare('SELECT signup_source FROM users WHERE id = ?')
      .bind(body.user.id)
      .first<{ signup_source: string | null }>();
    expect(userRow?.signup_source).toBe('remix');

    const authCheck = await SELF.fetch(`${ORIGIN}/api/v1/auth/session`, {
      headers: { cookie: sessionCookie },
    });
    expect(authCheck.status).toBe(200);
    expect(await authCheck.json()).toMatchObject({
      authenticated: true,
      user: { id: body.user.id, email: 'minh@studio.example' },
      pendingRegistration: null,
    });
  });

  it('TC-008 & biên bảo mật: draft mẫu pro vẫn tạo user free kèm cảnh báo; chặn tham số sai & blocked_identities', async () => {
    const proPending = await signPendingCookie('gh_t2_pro', 'protry@studio.example');
    const proRes = await SELF.fetch(`${ORIGIN}/api/v1/auth/complete-registration`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: proPending },
      body: JSON.stringify({
        acceptedTerms: true,
        transientDraft: { presetId: 'preset_cube_showcase', parameters: VALID_CUBE_PARAMS },
      }),
    });
    expect(proRes.status).toBe(200);
    expect(await proRes.json()).toMatchObject({
      user: { subscriptionPlan: 'free' },
      promotedScene: null,
      draftPromotionWarning: 'ERR_PRO_PLAN_REQUIRED',
    });
    expect(await env.DB.prepare('SELECT count(*) as c FROM scenes').first<{ c: number }>()).toEqual({ c: 0 });

    const badParamPending = await signPendingCookie('gh_t2_bad', 'bad@studio.example');
    const badParamRes = await SELF.fetch(`${ORIGIN}/api/v1/auth/complete-registration`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: badParamPending },
      body: JSON.stringify({
        acceptedTerms: true,
        transientDraft: { presetId: 'preset_3d_tilt', parameters: { lightIntensity: 99 } },
      }),
    });
    expect(badParamRes.status).toBe(422);
    expect(((await badParamRes.json()) as { error: { code: string } }).error.code).toBe(
      'ERR_INVALID_SCENE_PARAMETER',
    );
    expect(
      await env.DB.prepare('SELECT count(*) as c FROM users WHERE email = ?')
        .bind('bad@studio.example')
        .first<{ c: number }>(),
    ).toEqual({ c: 0 });

    await env.DB.prepare(
      `INSERT INTO blocked_identities (provider, provider_subject_hash, reason, blocked_at) VALUES ('github', ?, 'abuse', ?)`,
    )
      .bind(await sha256Hex('gh_t2_banned'), new Date().toISOString())
      .run();
    const bannedPending = await signPendingCookie('gh_t2_banned', 'banned@studio.example');
    const bannedRes = await SELF.fetch(`${ORIGIN}/api/v1/auth/complete-registration`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: bannedPending },
      body: JSON.stringify({ acceptedTerms: true }),
    });
    expect(bannedRes.status).toBe(403);
    expect(((await bannedRes.json()) as { error: { code: string } }).error.code).toBe(
      'ERR_ACCOUNT_SUSPENDED',
    );
    expect(
      getSetCookies(bannedRes).some((h) => h.startsWith('vs_pending_oauth=') && h.includes('Max-Age=0')),
    ).toBe(true);
  });
});
