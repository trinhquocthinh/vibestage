/// <reference types="@cloudflare/vitest-plugin/types" />
import { applyD1Migrations, env, SELF } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';

interface TestEnvWithMigrations extends Env {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
}

const ORIGIN = 'https://vibestage-sit.toniboy.io.vn';
const AUTH_URL = '/api/v1/social-exports/authorize';
const COMMIT_URL = '/api/v1/social-exports/commit';
const EXPORT_BODY = {
  presetId: 'preset_3d_tilt',
  aspectRatio: '4:5',
  scale: '1x',
  slideCount: 1,
};

function postJson(path: string, body: unknown, headers: Record<string, string> = {}) {
  return SELF.fetch(`${ORIGIN}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

function parseCookiePair(setCookie: string | null): string {
  return (setCookie ?? '').split(';')[0] ?? '';
}

async function expectErr(res: Response, status: number, code: string) {
  expect(res.status).toBe(status);
  expect(((await res.json()) as { error: { code: string } }).error.code).toBe(code);
}

async function runGuestExport(ip: string, existingCookie?: string) {
  const headers: Record<string, string> = { 'cf-connecting-ip': ip };
  if (existingCookie) {
    headers.cookie = existingCookie;
  }
  const authRes = await postJson(AUTH_URL, EXPORT_BODY, headers);
  expect(authRes.status).toBe(200);
  const setCookie = authRes.headers.get('set-cookie');
  const cookie = existingCookie ?? parseCookiePair(setCookie);
  const authData = (await authRes.json()) as { exportToken: string; remainingDailyQuota: number };

  const commitRes = await postJson(
    COMMIT_URL,
    { exportToken: authData.exportToken },
    { 'cf-connecting-ip': ip, cookie },
  );
  expect(commitRes.status).toBe(200);
  const commitData = (await commitRes.json()) as {
    committed: boolean;
    idempotentReplay: boolean;
    remainingDailyQuota: number;
  };
  return { cookie, setCookie, authData, commitData };
}

describe('Guest Cookie & Shared NAT Network Quota Integration (E2-S3-T5, BR-056, TC-061)', () => {
  beforeAll(async () => {
    const testEnv = env as TestEnvWithMigrations;
    await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS);
  });

  it('TC-061: 5 khách cùng IP NAT độc lập theo cookie vs_guest_q tới 3 lượt/người và chạm trần mạng 30/30', async () => {
    const sharedIp = '203.0.113.77';
    const otherIp = '198.51.100.201';
    const guestCookies: string[] = [];

    // 5 khách riêng biệt trên cùng IP NAT, mỗi người xuất 2 lượt (tổng mạng = 10).
    for (let g = 0; g < 5; g += 1) {
      const first = await runGuestExport(sharedIp);
      expect(first.setCookie).toContain('vs_guest_q=');
      expect(first.cookie.startsWith('vs_guest_q=')).toBe(true);
      expect(first.commitData.remainingDailyQuota).toBe(2);

      const second = await runGuestExport(sharedIp, first.cookie);
      expect(second.setCookie).toBeNull();
      expect(second.commitData.remainingDailyQuota).toBe(1);
      guestCookies.push(first.cookie);
    }

    // Khách #5 xuất lượt thứ 3 (tổng mạng = 11) -> 200, không cấp Set-Cookie mới, còn 0 lượt.
    const guest5Third = await runGuestExport(sharedIp, guestCookies[4]);
    expect(guest5Third.setCookie).toBeNull();
    expect(guest5Third.authData.remainingDailyQuota).toBe(1);
    expect(guest5Third.commitData.remainingDailyQuota).toBe(0);

    // Lượt thứ 4 của khách #5 bị chặn 429, trong khi khách #4 vẫn xuất được lượt thứ 3 (tổng mạng = 12).
    await expectErr(
      await postJson(AUTH_URL, EXPORT_BODY, { 'cf-connecting-ip': sharedIp, cookie: guestCookies[4]! }),
      429,
      'ERR_DAILY_QUOTA_EXCEEDED',
    );
    const guest4Third = await runGuestExport(sharedIp, guestCookies[3]);
    expect(guest4Third.commitData.remainingDailyQuota).toBe(0);

    // Tiếp tục tới 29/30 lượt trên cùng IP: 5 khách mới * 3 (= 27) + thêm 2 lượt của khách mới #7 (= 29).
    for (let extra = 0; extra < 5; extra += 1) {
      let cookie: string | undefined;
      for (let step = 0; step < 3; step += 1) {
        cookie = (await runGuestExport(sharedIp, cookie)).cookie;
      }
    }
    const extraGuest = await runGuestExport(sharedIp);
    await runGuestExport(sharedIp, extraGuest.cookie);

    // Tại 29/30: cấp 2 token cho 2 khách khác cookie cùng IP rồi commit song song -> đúng [200, 429] và chạm 30/30.
    const authWinnerA = await postJson(AUTH_URL, EXPORT_BODY, { 'cf-connecting-ip': sharedIp });
    const authWinnerB = await postJson(AUTH_URL, EXPORT_BODY, { 'cf-connecting-ip': sharedIp });
    expect(authWinnerA.status).toBe(200);
    expect(authWinnerB.status).toBe(200);
    const tokA = ((await authWinnerA.json()) as { exportToken: string }).exportToken;
    const tokB = ((await authWinnerB.json()) as { exportToken: string }).exportToken;
    const [raceA, raceB] = await Promise.all([
      postJson(COMMIT_URL, { exportToken: tokA }, { 'cf-connecting-ip': sharedIp }),
      postJson(COMMIT_URL, { exportToken: tokB }, { 'cf-connecting-ip': sharedIp }),
    ]);
    expect([raceA.status, raceB.status].sort((x, y) => x - y)).toEqual([200, 429]);

    // Phát lại idempotent ngay tại mốc 30/30 với token vừa thắng -> 200 idempotentReplay=true, remainingDailyQuota=0.
    const winningToken = raceA.status === 200 ? tokA : tokB;
    const replayAtCap = await postJson(
      COMMIT_URL,
      { exportToken: winningToken },
      { 'cf-connecting-ip': sharedIp },
    );
    expect(replayAtCap.status).toBe(200);
    expect(await replayAtCap.json()).toEqual({
      committed: true,
      idempotentReplay: true,
      remainingDailyQuota: 0,
    });

    // Tại 30/30: cả khách #1 (còn 1 lượt cookie) lẫn khách mới chưa có cookie trên IP này đều bị chặn 429.
    await expectErr(
      await postJson(AUTH_URL, EXPORT_BODY, { 'cf-connecting-ip': sharedIp, cookie: guestCookies[0]! }),
      429,
      'ERR_DAILY_QUOTA_EXCEEDED',
    );
    await expectErr(
      await postJson(AUTH_URL, EXPORT_BODY, { 'cf-connecting-ip': sharedIp }),
      429,
      'ERR_DAILY_QUOTA_EXCEEDED',
    );

    // Khách trên IP khác vẫn xuất 200 bình thường.
    const otherIpRes = await runGuestExport(otherIp);
    expect(otherIpRes.commitData).toEqual({
      committed: true,
      idempotentReplay: false,
      remainingDailyQuota: 2,
    });

    // Không lưu IP thô trong daily_export_quotas và có bản ghi mạng n:* đạt 30.
    const rows = await env.DB.prepare('SELECT actor_key, export_count FROM daily_export_quotas').all<{
      actor_key: string;
      export_count: number;
    }>();
    expect(rows.results.every((r) => !r.actor_key.includes(sharedIp) && !r.actor_key.includes(otherIp))).toBe(
      true,
    );
    expect(rows.results.some((r) => r.actor_key.startsWith('n:') && r.export_count === 30)).toBe(true);
  });

  it('cấp lại cookie mới khi vs_guest_q bị giả mạo và chặn 403 khi Guest A commit token của Guest B', async () => {
    const ip = '198.51.100.202';
    const forgedAuth = await postJson(AUTH_URL, EXPORT_BODY, {
      'cf-connecting-ip': ip,
      cookie: 'vs_guest_q=forged.signaturevalue',
    });
    expect(forgedAuth.status).toBe(200);
    const guestASetCookie = forgedAuth.headers.get('set-cookie');
    expect(guestASetCookie).toContain('vs_guest_q=');
    const guestACookie = parseCookiePair(guestASetCookie);
    expect(guestACookie).not.toBe('vs_guest_q=forged.signaturevalue');

    const guestBAuth = await postJson(AUTH_URL, EXPORT_BODY, { 'cf-connecting-ip': ip });
    expect(guestBAuth.status).toBe(200);
    const guestBToken = ((await guestBAuth.json()) as { exportToken: string }).exportToken;

    await expectErr(
      await postJson(
        COMMIT_URL,
        { exportToken: guestBToken },
        { 'cf-connecting-ip': ip, cookie: guestACookie },
      ),
      403,
      'ERR_FORBIDDEN_NOT_OWNER',
    );
  });
});
