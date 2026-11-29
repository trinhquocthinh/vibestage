import type { D1Database, D1PreparedStatement, D1Result } from '@cloudflare/workers-types';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import worker, { type WorkerEnv } from '../src/index.ts';
import { signWaitlistRemovalToken } from '../src/infrastructure/hmacToken.ts';

function createLocalD1Adapter(sqlite: DatabaseSync): D1Database {
  const wrapStmt = (sql: string, params: unknown[] = []) => ({
    sql,
    params,
    bind(...nextParams: unknown[]) {
      return wrapStmt(sql, nextParams);
    },
    async first<T = Record<string, unknown>>() {
      const row = sqlite.prepare(sql).get(...(params as string[])) as T | undefined;
      return row ?? null;
    },
    async run() {
      const info = sqlite.prepare(sql).run(...(params as string[]));
      return {
        success: true,
        meta: { changes: Number(info.changes), duration: 0, last_row_id: Number(info.lastInsertRowid) },
        results: [],
      } as unknown as D1Result;
    },
    async all() {
      const results = sqlite.prepare(sql).all(...(params as string[]));
      return { success: true, meta: {}, results } as unknown as D1Result;
    },
    async raw() {
      return [];
    },
  });

  return {
    prepare(sql: string) {
      return wrapStmt(sql) as unknown as D1PreparedStatement;
    },
    async batch(statements: D1PreparedStatement[]) {
      sqlite.exec('BEGIN');
      try {
        const out = [];
        for (const stmt of statements) {
          out.push(await stmt.run());
        }
        sqlite.exec('COMMIT');
        return out;
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
    },
    async exec(sql: string) {
      sqlite.exec(sql);
      return { count: 0, duration: 0 };
    },
  } as unknown as D1Database;
}

function createTestEnv(): { env: WorkerEnv; sqlite: DatabaseSync } {
  const sqlite = new DatabaseSync(':memory:');
  const ddl = readFileSync(resolve(import.meta.dirname, '../sql/0000_g0_schema.sql'), 'utf8');
  sqlite.exec(ddl);

  const env: WorkerEnv = {
    DB: createLocalD1Adapter(sqlite),
    ASSETS: { fetch: async () => new Response('ok', { status: 200 }) },
    SESSION_HMAC_SECRET: 'itest-hmac-secret-0123456789abcdef',
    APP_PUBLIC_ORIGIN: 'https://vibestage.toniboy.io.vn',
    ENVIRONMENT: 'test',
  };
  return { env, sqlite };
}

describe('Waitlist Worker — Kiểm thử tích hợp SQLite/D1 (TC-065 & SPEC-017/018)', () => {
  it('TC-065: gửi POST /api/v1/waitlist hai lần cùng email chỉ tạo đúng 1 bản ghi', async () => {
    const { env, sqlite } = createTestEnv();

    for (let i = 0; i < 2; i += 1) {
      const req = new Request('https://vibestage.toniboy.io.vn/api/v1/waitlist', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://vibestage.toniboy.io.vn',
          'CF-Connecting-IP': '203.0.113.10',
        },
        body: JSON.stringify({ email: 'Creator@Example.com', consent: true, ref: 'x_post' }),
      });
      const res = await worker.fetch(req, env);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ joined: true });
    }

    const rows = sqlite.prepare('SELECT email, consented_at, ref FROM waitlist_signups').all() as Array<{
      email: string;
      consented_at: string;
      ref: string | null;
    }>;
    expect(rows).toHaveLength(1);
    expect(rows[0]?.email).toBe('creator@example.com');
    expect(rows[0]?.ref).toBe('x_post');
    expect(rows[0]?.consented_at).toBeTruthy();
  });

  it('TC-066 qua HTTP: từ chối consent = false với 422 ERR_WAITLIST_CONSENT_REQUIRED', async () => {
    const { env, sqlite } = createTestEnv();
    const req = new Request('https://vibestage.toniboy.io.vn/api/v1/waitlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://vibestage.toniboy.io.vn' },
      body: JSON.stringify({ email: 'noconsent@example.com', consent: false }),
    });
    const res = await worker.fetch(req, env);
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ error: { code: 'ERR_WAITLIST_CONSENT_REQUIRED' } });
    expect(sqlite.prepare('SELECT COUNT(*) AS c FROM waitlist_signups').get()).toEqual({ c: 0 });
  });

  it('xóa bản ghi waitlist theo token HMAC hợp lệ và chặn khi vượt rate limit', async () => {
    const { env, sqlite } = createTestEnv();

    // Nạp 1 bản ghi và xóa qua DELETE /api/v1/waitlist
    await worker.fetch(
      new Request('https://vibestage.toniboy.io.vn/api/v1/waitlist', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://vibestage.toniboy.io.vn',
          'CF-Connecting-IP': '198.51.100.2',
        },
        body: JSON.stringify({ email: 'bye@example.com', consent: true, ref: 'threads' }),
      }),
      env,
    );

    const token = await signWaitlistRemovalToken(env.SESSION_HMAC_SECRET, 'bye@example.com');
    const delRes = await worker.fetch(
      new Request('https://vibestage.toniboy.io.vn/api/v1/waitlist', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', Origin: 'https://vibestage.toniboy.io.vn' },
        body: JSON.stringify({ email: 'bye@example.com', token }),
      }),
      env,
    );
    expect(delRes.status).toBe(200);
    expect(sqlite.prepare('SELECT COUNT(*) AS c FROM waitlist_signups').get()).toEqual({ c: 0 });

    // Kiểm tra rate limit: từ lần thứ 11 trong 1 phút trả 429 ERR_RATE_LIMITED
    for (let i = 0; i < 9; i += 1) {
      await worker.fetch(
        new Request('https://vibestage.toniboy.io.vn/api/v1/waitlist', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: 'https://vibestage.toniboy.io.vn',
            'CF-Connecting-IP': '198.51.100.2',
          },
          body: JSON.stringify({ email: `u${i}@example.com`, consent: true }),
        }),
        env,
      );
    }
    const blocked = await worker.fetch(
      new Request('https://vibestage.toniboy.io.vn/api/v1/waitlist', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://vibestage.toniboy.io.vn',
          'CF-Connecting-IP': '198.51.100.2',
        },
        body: JSON.stringify({ email: 'u11@example.com', consent: true }),
      }),
      env,
    );
    expect(blocked.status).toBe(429);
    expect(await blocked.json()).toMatchObject({ error: { code: 'ERR_RATE_LIMITED' } });
  });

  it('ghi nhận lô product_events và health endpoint trả 200', async () => {
    const { env, sqlite } = createTestEnv();

    const healthRes = await worker.fetch(new Request('https://vibestage.toniboy.io.vn/api/v1/health'), env);
    expect(healthRes.status).toBe(200);
    expect(await healthRes.json()).toMatchObject({ ok: true });

    const evRes = await worker.fetch(
      new Request('https://vibestage.toniboy.io.vn/api/v1/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://vibestage.toniboy.io.vn' },
        body: JSON.stringify({
          measurementId: 'mid-test-1234',
          events: [{ name: 'preset_opened', occurredAtMs: Date.now(), props: { presetId: 'tilt-card', ref: 'x_post' } }],
        }),
      }),
      env,
    );
    expect(evRes.status).toBe(202);
    expect(sqlite.prepare('SELECT COUNT(*) AS c FROM product_events').get()).toEqual({ c: 1 });
  });
});
