/// <reference types="@cloudflare/vitest-plugin/types" />
import { applyD1Migrations, env, SELF } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';

interface TestEnvWithMigrations extends Env {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
}

describe('Miniflare D1 Schema & Health Endpoint (E0)', () => {
  beforeAll(async () => {
    const testEnv = env as TestEnvWithMigrations;
    // Giả lập bảng waitlist_signups từ G0 đã tồn tại trước khi chạy migration gốc E0
    await testEnv.DB.exec(
      'CREATE TABLE IF NOT EXISTS waitlist_signups (email TEXT PRIMARY KEY, consented_at TEXT NOT NULL, ref TEXT, invited_at TEXT);',
    );
    await testEnv.DB.prepare(
      "INSERT OR IGNORE INTO waitlist_signups (email, consented_at, ref) VALUES ('g0-user@example.com', '2026-11-29T00:00:00Z', 'x_post')",
    ).run();

    await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS);
  });

  it('GET /api/v1/health trả 200 kèm kết quả ping D1', async () => {
    const response = await SELF.fetch('https://vibestage-sit.toniboy.io.vn/api/v1/health');
    expect(response.status).toBe(200);
    const body = (await response.json()) as { ok: boolean; dbLatencyMs: number; environment: string };
    expect(body.ok).toBe(true);
    expect(body.dbLatencyMs).toBeGreaterThanOrEqual(0);
    expect(body.environment).toBe('local');
  });

  it('khởi tạo đủ 20 bảng, seed 3 gói quota_policies và bảo toàn dữ liệu waitlist G0', async () => {
    const tablesResult = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name != 'd1_migrations' ORDER BY name",
    ).all<{ name: string }>();

    const names = tablesResult.results.map((r: { name: string }) => r.name);
    expect(names).toHaveLength(20);
    expect(names).toEqual(
      expect.arrayContaining([
        'users',
        'oauth_identities',
        'sessions',
        'scene_presets',
        'media_assets',
        'scenes',
        'scene_posters',
        'scene_remixes',
        'stage_profiles',
        'stage_blocks',
        'quota_policies',
        'daily_export_quotas',
        'abuse_reports',
        'rate_limit_buckets',
        'subscription_events',
        'product_events',
        'waitlist_signups',
        'blocked_identities',
        'revoked_handles',
        'admin_audit_log',
      ]),
    );

    const quotas = await env.DB.prepare('SELECT plan FROM quota_policies ORDER BY plan').all<{
      plan: string;
    }>();
    expect(quotas.results.map((q: { plan: string }) => q.plan)).toEqual(['free', 'guest', 'pro']);

    const preserved = await env.DB.prepare('SELECT email, ref FROM waitlist_signups').all<{
      email: string;
      ref: string;
    }>();
    expect(preserved.results).toEqual([{ email: 'g0-user@example.com', ref: 'x_post' }]);
  });
});
