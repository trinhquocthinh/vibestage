/// <reference types="@cloudflare/vitest-plugin/types" />
import { applyD1Migrations, env, SELF } from 'cloudflare:test';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../../src/app.js';

interface TestEnvWithMigrations extends Env {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
}

const ORIGIN = 'https://vibestage-sit.toniboy.io.vn';
const AUTH_URL = '/api/v1/social-exports/authorize';
const COMMIT_URL = '/api/v1/social-exports/commit';

function postJson(path: string, body: unknown, headers: Record<string, string> = {}) {
  return SELF.fetch(`${ORIGIN}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

function postApp(
  app: ReturnType<typeof createApiApp>,
  path: string,
  body: unknown,
  ip: string,
  cookie?: string,
) {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': ip };
  if (cookie) {
    headers.cookie = cookie;
  }
  return app.fetch(
    new Request(`${ORIGIN}${path}`, { method: 'POST', headers, body: JSON.stringify(body) }),
    env,
  );
}

async function seedSession(userKey: string, plan: 'free' | 'pro') {
  const res = await postJson('/api/v1/dev/seed-session', { userKey, plan });
  expect(res.status).toBe(200);
  const cookie = (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  return { cookie, userId: ((await res.json()) as { user: { id: string } }).user.id };
}

async function expectErr(res: Response, status: number, code: string) {
  expect(res.status).toBe(status);
  expect(((await res.json()) as { error: { code: string } }).error.code).toBe(code);
}

describe('Social Exports Authorize/Commit & Guest UTC Quota Integration (E2-S3-T1)', () => {
  beforeAll(async () => {
    const testEnv = env as TestEnvWithMigrations;
    await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS);
  });

  it('TC-012 & TC-013: guest dùng đủ 3/3 lượt, không lưu IP thô, idempotent retry và chống race tại 2/3', async () => {
    const guestIp = '203.0.113.42';
    const headers: Record<string, string> = { 'cf-connecting-ip': guestIp };
    const reqBody = {
      presetId: 'preset_3d_tilt',
      aspectRatio: '4:5',
      scale: '1x',
      slides: [{ headline: 'Hello' }],
      signature: { mode: 'none' },
    };

    for (const remaining of [2, 1]) {
      const authRes = await postJson(AUTH_URL, reqBody, headers);
      expect(authRes.status).toBe(200);
      const setCookie = authRes.headers.get('set-cookie');
      if (!headers.cookie && setCookie) {
        headers.cookie = setCookie.split(';')[0] ?? '';
      }
      const auth = (await authRes.json()) as {
        exportToken: string;
        effectiveSignature: { mode: string; customHandle: string | null };
        resolutionPx: { width: number; height: number };
      };
      expect(auth.resolutionPx).toEqual({ width: 1080, height: 1350 });
      expect(auth.effectiveSignature).toEqual({ mode: 'platform_badge', customHandle: null });

      const c1 = await postJson(COMMIT_URL, { exportToken: auth.exportToken }, headers);
      expect(c1.status).toBe(200);
      expect(await c1.json()).toEqual({
        committed: true,
        idempotentReplay: false,
        remainingDailyQuota: remaining,
      });

      const replay = await postJson(COMMIT_URL, { exportToken: auth.exportToken }, headers);
      expect(replay.status).toBe(200);
      expect(await replay.json()).toEqual({
        committed: true,
        idempotentReplay: true,
        remainingDailyQuota: remaining,
      });
    }

    // Tại 2/3: cấp 2 token và commit đồng thời -> đúng 1 token 200 và 1 token 429.
    const [a1, a2] = await Promise.all([
      postJson(AUTH_URL, { presetId: 'preset_3d_tilt', aspectRatio: '4:5', slideCount: 1 }, headers),
      postJson(AUTH_URL, { presetId: 'preset_3d_tilt', aspectRatio: '4:5', slideCount: 1 }, headers),
    ]);
    const t1 = ((await a1.json()) as { exportToken: string }).exportToken;
    const t2 = ((await a2.json()) as { exportToken: string }).exportToken;
    const [r1, r2] = await Promise.all([
      postJson(COMMIT_URL, { exportToken: t1 }, headers),
      postJson(COMMIT_URL, { exportToken: t2 }, headers),
    ]);
    expect([r1.status, r2.status].sort((x, y) => x - y)).toEqual([200, 429]);

    await expectErr(
      await postJson(AUTH_URL, { presetId: 'preset_3d_tilt', aspectRatio: '4:5', slideCount: 1 }, headers),
      429,
      'ERR_DAILY_QUOTA_EXCEEDED',
    );

    const rows = await env.DB.prepare('SELECT actor_key, export_count FROM daily_export_quotas').all<{
      actor_key: string;
      export_count: number;
    }>();
    expect(rows.results.every((row) => !row.actor_key.includes(guestIp))).toBe(true);
    expect(rows.results.some((row) => row.actor_key.startsWith('g:') && row.export_count === 3)).toBe(true);
    expect(rows.results.some((row) => row.actor_key.startsWith('n:') && row.export_count === 3)).toBe(true);
  });

  it('TC-014, TC-015, TC-016 & tài khoản suspended: phân quyền free/pro, Carousel 5 vs 12 trang, custom_handle', async () => {
    const freeUser = await seedSession('exp_free', 'free');
    const proUser = await seedSession('exp_pro', 'pro');
    const authErr = (body: unknown, headers: Record<string, string>, status: number, code: string) =>
      postJson(AUTH_URL, body, headers).then((res) => expectErr(res, status, code));

    await authErr(
      { presetId: 'preset_cube_showcase', aspectRatio: '1:1', slideCount: 1 },
      { 'cf-connecting-ip': '198.51.100.7' },
      403,
      'ERR_PRO_PLAN_REQUIRED',
    );
    await authErr(
      { presetId: 'preset_3d_tilt', aspectRatio: '1:1', scale: '2x', slideCount: 1 },
      { cookie: freeUser.cookie },
      403,
      'ERR_PRO_PLAN_REQUIRED',
    );

    const carouselAuth = await postJson(
      AUTH_URL,
      { presetId: 'preset_3d_tilt', aspectRatio: '1:1', slides: [{}, {}, {}, {}, {}] },
      { cookie: freeUser.cookie },
    );
    expect(carouselAuth.status).toBe(200);
    const { exportToken } = (await carouselAuth.json()) as { exportToken: string };
    const carouselCommit = await postJson(COMMIT_URL, { exportToken }, { cookie: freeUser.cookie });
    expect(carouselCommit.status).toBe(200);
    expect(await carouselCommit.json()).toEqual({
      committed: true,
      idempotentReplay: false,
      remainingDailyQuota: 19,
    });

    await authErr(
      { presetId: 'preset_3d_tilt', aspectRatio: '1:1', slideCount: 12 },
      { cookie: freeUser.cookie },
      422,
      'ERR_CAROUSEL_SLIDE_LIMIT',
    );

    const proPayload = {
      presetId: 'preset_cube_showcase',
      aspectRatio: '1:1',
      scale: '2x',
      slideCount: 1,
      signature: { mode: 'custom_handle', customHandle: '@minh.design' },
    };
    const proOk = await postJson(AUTH_URL, proPayload, { cookie: proUser.cookie });
    expect(proOk.status).toBe(200);
    const proData = (await proOk.json()) as {
      resolutionPx: { width: number; height: number };
      effectiveSignature: { mode: string; customHandle: string | null };
    };
    expect(proData.resolutionPx).toEqual({ width: 2160, height: 2160 });
    expect(proData.effectiveSignature).toEqual({ mode: 'custom_handle', customHandle: '@minh.design' });

    await authErr(
      { ...proPayload, signature: { mode: 'custom_handle', customHandle: 'VibeStage Official' } },
      { cookie: proUser.cookie },
      422,
      'ERR_INVALID_SIGNATURE_HANDLE',
    );

    const lockedUser = await seedSession('exp_locked', 'free');
    await env.DB.prepare("UPDATE users SET account_status = 'suspended' WHERE id = ?")
      .bind(lockedUser.userId)
      .run();
    await authErr(
      { presetId: 'preset_3d_tilt', slideCount: 1 },
      { cookie: lockedUser.cookie },
      403,
      'ERR_ACCOUNT_SUSPENDED',
    );
  });

  it('TC-049: hạn mức guest tự động đặt lại đúng mốc 00:00 UTC (23:59:50Z -> 00:00:01Z)', async () => {
    const app = createApiApp();
    const ip = '198.51.100.88';
    const body = { presetId: 'preset_3d_tilt', aspectRatio: '4:5', slideCount: 1 };
    let guestCookie: string | undefined;

    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-11-29T23:59:50.000Z'));
      for (let i = 0; i < 3; i += 1) {
        const authRes = await postApp(app, AUTH_URL, body, ip, guestCookie);
        expect(authRes.status).toBe(200);
        if (!guestCookie) {
          guestCookie = (authRes.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
        }
        const { exportToken } = (await authRes.json()) as { exportToken: string };
        expect((await postApp(app, COMMIT_URL, { exportToken }, ip, guestCookie)).status).toBe(200);
      }

      await expectErr(await postApp(app, AUTH_URL, body, ip, guestCookie), 429, 'ERR_DAILY_QUOTA_EXCEEDED');

      vi.setSystemTime(new Date('2026-11-30T00:00:01.000Z'));
      const nextAuth = await postApp(app, AUTH_URL, body, ip, guestCookie);
      expect(nextAuth.status).toBe(200);
      const next = (await nextAuth.json()) as { exportToken: string; remainingDailyQuota: number };
      expect(next.remainingDailyQuota).toBe(3);

      const nextCommit = await postApp(app, COMMIT_URL, { exportToken: next.exportToken }, ip, guestCookie);
      expect(nextCommit.status).toBe(200);
      expect(await nextCommit.json()).toEqual({
        committed: true,
        idempotentReplay: false,
        remainingDailyQuota: 2,
      });
    } finally {
      vi.useRealTimers();
    }
  });
});
