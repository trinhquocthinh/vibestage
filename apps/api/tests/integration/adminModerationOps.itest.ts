/// <reference types="@cloudflare/vitest-plugin/types" />
import { applyD1Migrations, env, SELF } from 'cloudflare:test';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { sha256Hex } from '../../src/shared/utils/crypto/hmacSign.js';
import {
  ADMIN_TEST_ORIGIN,
  attemptGitHubOAuthCallback,
  createAdminOpsFetchMock,
  generateAdminTestKeys,
  resetAdminOpsTables,
  seedAdminTestMember,
  sendAdminTestJson,
  signAdminTestJwt,
} from './adminOpsTestUtils.js';

interface TestEnvWithMigrations extends Env {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
}

const EXPORT_PAYLOAD = {
  presetId: 'preset_3d_tilt',
  aspectRatio: '4:5',
  scale: '1x',
  slides: [{ headline: 'Hi' }],
  signature: { mode: 'platform_badge' },
};
const VICTIM_GITHUB_ID = 9069;

describe('Admin Extended Ops API Integration (E5-S1-T3a, TC-068, TC-069, TC-072)', () => {
  const originalFetch = globalThis.fetch;
  let privateKey: CryptoKey;
  let publicJwk: JsonWebKey & { readonly kid: string };

  beforeAll(async () => {
    const testEnv = env as TestEnvWithMigrations;
    await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS);
    const keys = await generateAdminTestKeys();
    privateKey = keys.privateKey;
    publicJwk = keys.publicJwk;
  });

  beforeEach(async () => {
    await resetAdminOpsTables();
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      createAdminOpsFetchMock(publicJwk, VICTIM_GITHUB_ID, originalFetch),
    );
  });

  afterEach(() => vi.restoreAllMocks());

  it('TC-068: PATCH /api/v1/admin/quota-policies/free đổi hạn mức có hiệu lực ngay ở lượt xuất thứ 3 và ghi audit log', async () => {
    const adminHdr = { 'Cf-Access-Jwt-Assertion': await signAdminTestJwt(privateKey) };
    const listRes = await SELF.fetch(`${ADMIN_TEST_ORIGIN}/api/v1/admin/quota-policies`, {
      headers: adminHdr,
    });
    expect(listRes.status).toBe(200);
    expect(((await listRes.json()) as { items: unknown[] }).items.length).toBeGreaterThanOrEqual(3);

    const patchRes = await sendAdminTestJson(
      '/api/v1/admin/quota-policies/free',
      'PATCH',
      { maxDailySocialExports: 2, note: 'Tighten free daily exports' },
      adminHdr,
    );
    expect(patchRes.status).toBe(200);
    expect(((await patchRes.json()) as { maxDailySocialExports: number }).maxDailySocialExports).toBe(2);

    const member = await seedAdminTestMember('t3_tc068', 't3-quota-user');
    for (let i = 0; i < 2; i += 1) {
      const auth = await sendAdminTestJson('/api/v1/social-exports/authorize', 'POST', EXPORT_PAYLOAD, {
        cookie: member.cookie,
      });
      expect(auth.status).toBe(200);
      const { exportToken } = (await auth.json()) as { exportToken: string };
      expect(
        (
          await sendAdminTestJson(
            '/api/v1/social-exports/commit',
            'POST',
            { exportToken },
            { cookie: member.cookie },
          )
        ).status,
      ).toBe(200);
    }

    const third = await sendAdminTestJson('/api/v1/social-exports/authorize', 'POST', EXPORT_PAYLOAD, {
      cookie: member.cookie,
    });
    expect(third.status).toBe(429);
    expect(((await third.json()) as { error: { code: string } }).error.code).toBe('ERR_DAILY_QUOTA_EXCEEDED');

    const audit = await env.DB.prepare(
      "SELECT action, target_id FROM admin_audit_log WHERE action = 'quota_policy_update'",
    ).first<{ action: string; target_id: string }>();
    expect(audit).toEqual({ action: 'quota_policy_update', target_id: 'free' });
  });

  it('TC-069: suspend tài khoản hủy phiên, ẩn hồ sơ & remix 404, chặn OAuth đăng nhập lại ERR_ACCOUNT_SUSPENDED', async () => {
    const adminHdr = { 'Cf-Access-Jwt-Assertion': await signAdminTestJwt(privateKey) };
    const victim = await seedAdminTestMember('t3_tc069', 't3-suspend-victim', 'published', VICTIM_GITHUB_ID);
    const bystander = await seedAdminTestMember('t3_tc069_other', 't3-bystander');

    const res = await sendAdminTestJson(
      `/api/v1/admin/users/${victim.userId}/suspend`,
      'POST',
      { reason: 'Phishing' },
      adminHdr,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ suspended: true, userId: victim.userId, blockedIdentityCount: 1 });

    // Phiên cũ bị xóa sạch -> /me 401/403, public stage 404, scene remix bởi user khác 404:
    const meRes = await SELF.fetch(`${ADMIN_TEST_ORIGIN}/api/v1/stage-profiles/me`, {
      headers: { cookie: victim.cookie },
    });
    expect([401, 403]).toContain(meRes.status);
    expect(
      (await SELF.fetch(`${ADMIN_TEST_ORIGIN}/api/v1/stage-profiles/public/${victim.handle}`)).status,
    ).toBe(404);
    expect(
      (
        await sendAdminTestJson(
          `/api/v1/scenes/${victim.sceneId}/remix`,
          'POST',
          {},
          { cookie: bystander.cookie },
        )
      ).status,
    ).toBe(404);

    // Đăng nhập lại bằng GitHub OAuth cũ -> redirect 302 tới /login?error=ERR_ACCOUNT_SUSPENDED:
    const oauthCb = await attemptGitHubOAuthCallback();
    expect(oauthCb.status).toBe(302);
    expect(oauthCb.headers.get('location')).toBe(`${ADMIN_TEST_ORIGIN}/login?error=ERR_ACCOUNT_SUSPENDED`);

    const blocked = await env.DB.prepare(
      'SELECT provider_subject_hash FROM blocked_identities WHERE provider = ?',
    )
      .bind('github')
      .first<{ provider_subject_hash: string }>();
    expect(blocked?.provider_subject_hash).toBe(await sha256Hex(victim.providerSubject));

    const audit = await env.DB.prepare(
      "SELECT action, target_id FROM admin_audit_log WHERE action = 'user_suspend'",
    ).first<{ action: string; target_id: string }>();
    expect(audit).toEqual({ action: 'user_suspend', target_id: victim.userId });
  });

  it('TC-072 & Weekly Metrics / Audit Logs: thu hồi handle chặn publish lại revoked-*, trả 409 ERR_HANDLE_REVOKED và tổng hợp phễu tuần', async () => {
    const adminHdr = { 'Cf-Access-Jwt-Assertion': await signAdminTestJwt(privateKey) };
    const pubOwner = await seedAdminTestMember('t3_tc072_pub', 'brand-claim', 'published');
    const suspOwner = await seedAdminTestMember('t3_tc072_susp', 'brand-locked', 'suspended');
    const otherUser = await seedAdminTestMember('t3_tc072_other', 'other-creator');

    const revokePub = await sendAdminTestJson(
      `/api/v1/admin/stage-profiles/${pubOwner.profileId}/revoke-handle`,
      'POST',
      { reason: 'Verified trademark notice' },
      adminHdr,
    );
    expect(revokePub.status).toBe(200);
    const revBody = (await revokePub.json()) as {
      revoked: boolean;
      temporaryHandle: string;
      revokedHandle: string;
    };
    expect(revBody).toMatchObject({ revoked: true, revokedHandle: 'brand-claim' });
    expect(revBody.temporaryHandle).toMatch(/^revoked-/u);

    const pubRow = await env.DB.prepare('SELECT status, handle FROM stage_profiles WHERE id = ?')
      .bind(pubOwner.profileId)
      .first<{ status: string; handle: string }>();
    expect(pubRow).toEqual({ status: 'draft', handle: revBody.temporaryHandle });

    // Chủ cũ thử publish lại giữ nguyên handle tạm revoked-* -> 409 ERR_HANDLE_RESERVED_OR_TAKEN:
    const republishTmp = await sendAdminTestJson(
      '/api/v1/stage-profiles/me',
      'PUT',
      {
        handle: revBody.temporaryHandle,
        displayName: 'Back',
        targetStatus: 'published',
        blocks: [{ sceneId: pubOwner.sceneId, gridSpan: '1x1', orderIndex: 0 }],
      },
      { cookie: pubOwner.cookie },
    );
    expect(republishTmp.status).toBe(409);
    expect(((await republishTmp.json()) as { error: { code: string } }).error.code).toBe(
      'ERR_HANDLE_RESERVED_OR_TAKEN',
    );

    // Hồ sơ đã suspended bị thu hồi handle PHẢI giữ nguyên status='suspended':
    expect(
      (
        await sendAdminTestJson(
          `/api/v1/admin/stage-profiles/${suspOwner.profileId}/revoke-handle`,
          'POST',
          { reason: 'TM' },
          adminHdr,
        )
      ).status,
    ).toBe(200);
    const suspRow = await env.DB.prepare('SELECT status FROM stage_profiles WHERE id = ?')
      .bind(suspOwner.profileId)
      .first<{ status: string }>();
    expect(suspRow?.status).toBe('suspended');

    // User khác thử đăng ký lại handle cũ -> 409 ERR_HANDLE_REVOKED:
    const reclaim = await sendAdminTestJson(
      '/api/v1/stage-profiles/me',
      'PUT',
      { handle: 'brand-claim', displayName: 'Squatter', targetStatus: 'draft', blocks: [] },
      { cookie: otherUser.cookie },
    );
    expect(reclaim.status).toBe(409);
    expect(((await reclaim.json()) as { error: { code: string } }).error.code).toBe('ERR_HANDLE_REVOKED');

    // Seed product_events + signup_source -> kiểm GET /api/v1/admin/metrics/weekly & audit-logs:
    const nowIso = new Date().toISOString();
    const utcDate = nowIso.slice(0, 10);
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET signup_source = ? WHERE id = ?').bind('remix', pubOwner.userId),
      env.DB.prepare(
        `INSERT INTO product_events (id, name, measurement_id, elapsed_ms, occurred_at, utc_date)
         VALUES ('ev_1', 'preset_opened', 'm_w1', NULL, ?, ?),
                ('ev_2', 'social_export_committed', 'm_w1', 45000, ?, ?),
                ('ev_3', 'pro_intent_clicked', 'm_w1', NULL, ?, ?)`,
      ).bind(nowIso, utcDate, nowIso, utcDate, nowIso, utcDate),
    ]);

    const metricsRes = await SELF.fetch(`${ADMIN_TEST_ORIGIN}/api/v1/admin/metrics/weekly?weeks=4`, {
      headers: adminHdr,
    });
    expect(metricsRes.status).toBe(200);
    const metrics = (await metricsRes.json()) as {
      totalEvents: number;
      weeks: Array<{ activated60sSessions: number; proIntentCount: number }>;
    };
    expect(metrics.totalEvents).toBe(3);
    expect(metrics.weeks[metrics.weeks.length - 1]?.activated60sSessions).toBe(1);
    expect(metrics.weeks[metrics.weeks.length - 1]?.proIntentCount).toBe(1);

    const logsRes = await SELF.fetch(`${ADMIN_TEST_ORIGIN}/api/v1/admin/audit-logs?limit=10`, {
      headers: adminHdr,
    });
    expect(logsRes.status).toBe(200);
    expect(((await logsRes.json()) as { items: unknown[] }).items.length).toBeGreaterThanOrEqual(2);
  });
});
