/// <reference types="@cloudflare/vitest-plugin/types" />
import { applyD1Migrations, env, SELF } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';

interface TestEnvWithMigrations extends Env {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
}

const ORIGIN = 'https://vibestage-sit.toniboy.io.vn';
const EVENTS_URL = '/api/v1/events';

const postJson = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  SELF.fetch(`${ORIGIN}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });

async function seedFreeSession(userKey: string) {
  const res = await postJson('/api/v1/dev/seed-session', { userKey, plan: 'free' });
  expect(res.status).toBe(200);
  const cookie = (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  return { cookie, userId: ((await res.json()) as { user: { id: string } }).user.id };
}

async function expectErr(res: Response, status: number, code: string) {
  expect(res.status).toBe(status);
  expect(((await res.json()) as { error: { code: string } }).error.code).toBe(code);
}

const formatTodayUtc = () => new Date().toISOString().slice(0, 10);

describe('Product Events Funnel Analytics Integration (E2-S4-T1, SPEC-017, BR-050, TC-062, TC-064)', () => {
  beforeAll(async () => {
    const testEnv = env as TestEnvWithMigrations;
    await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS);
  });

  it('TC-062 (SPEC-017, BR-050, NFR-8): ghi preset_opened + social_export_committed, cấp vs_mid và không lưu email/IP', async () => {
    const nowMs = Date.now();
    const res = await postJson(
      EVENTS_URL,
      {
        events: [
          {
            name: 'preset_opened',
            occurredAtMs: nowMs - 42_000,
            props: {
              presetId: 'preset_3d_tilt',
              ref: 'badge',
              email: 'leak@example.com',
              ip: '203.0.113.88',
            },
          },
          {
            name: 'social_export_committed',
            occurredAtMs: nowMs,
            props: { presetId: 'preset_3d_tilt', ref: 'badge', elapsedMsSinceOpen: 42_000 },
          },
        ],
      },
      { 'cf-connecting-ip': '203.0.113.88' },
    );

    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ accepted: 2 });
    const setCookie = res.headers.get('set-cookie');
    expect(setCookie).toContain(`vs_mid=${formatTodayUtc()}_`);
    expect(setCookie).not.toContain('HttpOnly');

    const rows = await env.DB.prepare(
      'SELECT name, measurement_id, user_id, preset_id, ref, elapsed_ms FROM product_events ORDER BY occurred_at ASC',
    ).all<Record<string, unknown>>();
    expect(rows.results).toHaveLength(2);
    expect(rows.results[0]).toMatchObject({
      name: 'preset_opened',
      preset_id: 'preset_3d_tilt',
      ref: 'badge',
      elapsed_ms: null,
      user_id: null,
    });
    expect(rows.results[1]).toMatchObject({
      name: 'social_export_committed',
      preset_id: 'preset_3d_tilt',
      ref: 'badge',
      elapsed_ms: 42_000,
      user_id: null,
    });

    const cols = (
      await env.DB.prepare("PRAGMA table_info('product_events')").all<{ name: string }>()
    ).results.map((c) => c.name);
    expect(cols).toEqual([
      'id',
      'name',
      'measurement_id',
      'user_id',
      'preset_id',
      'ref',
      'elapsed_ms',
      'occurred_at',
      'utc_date',
    ]);
    expect(cols.some((c) => /email|ip|user_agent/iu.test(c))).toBe(false);

    const serialized = JSON.stringify(rows.results);
    expect(serialized).not.toContain('leak@example.com');
    expect(serialized).not.toContain('203.0.113.88');
  });

  it('TC-064: từ chối toàn bộ lô chứa page_scroll_depth với 422 ERR_UNKNOWN_EVENT và không ghi bản ghi nào', async () => {
    const before = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM product_events').first<{
      cnt: number;
    }>();
    const res = await postJson(
      EVENTS_URL,
      {
        events: [
          { name: 'preset_opened', occurredAtMs: Date.now(), props: { presetId: 'preset_3d_tilt' } },
          { name: 'page_scroll_depth', occurredAtMs: Date.now() },
        ],
      },
      { 'cf-connecting-ip': '203.0.113.89' },
    );
    await expectErr(res, 422, 'ERR_UNKNOWN_EVENT');

    const after = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM product_events').first<{
      cnt: number;
    }>();
    expect(after?.cnt).toBe(before?.cnt);
  });

  it('khử trùng pro_intent_clicked đúng 1 lần cho mỗi tài khoản thành viên free', async () => {
    const { cookie, userId } = await seedFreeSession('pro_intent_free_1');
    const payload = { events: [{ name: 'pro_intent_clicked', occurredAtMs: Date.now() }] };
    const headers = { 'cf-connecting-ip': '203.0.113.90', cookie };

    const first = await postJson(EVENTS_URL, payload, headers);
    expect(first.status).toBe(202);
    expect(await first.json()).toEqual({ accepted: 1 });

    const second = await postJson(EVENTS_URL, payload, headers);
    expect(second.status).toBe(202);
    expect(await second.json()).toEqual({ accepted: 0 });

    const countRow = await env.DB.prepare(
      "SELECT COUNT(*) AS cnt FROM product_events WHERE user_id = ?1 AND name = 'pro_intent_clicked'",
    )
      .bind(userId)
      .first<{ cnt: number }>();
    expect(countRow?.cnt).toBe(1);
  });

  it('xoay cookie vs_mid cũ sang ngày UTC hiện tại, nhận số thực performance.now và chặn 429 ERR_RATE_LIMITED', async () => {
    const rotateRes = await postJson(
      EVENTS_URL,
      {
        events: [
          {
            name: 'badge_clicked',
            occurredAtMs: Date.now() + 0.4,
            props: { elapsedMsSinceOpen: 41_999.6 },
          },
          {
            name: 'preset_opened',
            occurredAtMs: Date.now(),
            props: { elapsedMsSinceOpen: -5 },
          },
        ],
      },
      { 'cf-connecting-ip': '198.51.100.77', cookie: 'vs_mid=1999-12-31_0123456789abcdef01234567' },
    );
    expect(rotateRes.status).toBe(202);
    expect(await rotateRes.json()).toEqual({ accepted: 2 });
    const rotatedSetCookie = rotateRes.headers.get('set-cookie');
    expect(rotatedSetCookie).toContain(`vs_mid=${formatTodayUtc()}_`);
    expect(rotatedSetCookie).not.toContain('1999-12-31_');

    // Làm sạch rate_limit_buckets, tạo 1 hit cho IP riêng, xác nhận không lộ IP thô rồi bơm chạm ngưỡng 60.
    await env.DB.prepare('DELETE FROM rate_limit_buckets').run();
    const rateIp = '198.51.100.78';
    const eventBody = { events: [{ name: 'badge_clicked', occurredAtMs: Date.now() }] };
    expect((await postJson(EVENTS_URL, eventBody, { 'cf-connecting-ip': rateIp })).status).toBe(202);

    const buckets = await env.DB.prepare('SELECT bucket_key, hit_count FROM rate_limit_buckets').all<{
      bucket_key: string;
      hit_count: number;
    }>();
    expect(buckets.results).toHaveLength(1);
    expect(buckets.results[0]?.bucket_key).not.toContain(rateIp);
    expect(buckets.results[0]?.hit_count).toBe(1);

    await env.DB.prepare('UPDATE rate_limit_buckets SET hit_count = 60').run();
    const limitedRes = await postJson(EVENTS_URL, eventBody, { 'cf-connecting-ip': rateIp });
    await expectErr(limitedRes, 429, 'ERR_RATE_LIMITED');
  });
});
