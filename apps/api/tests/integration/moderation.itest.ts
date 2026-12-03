/// <reference types="@cloudflare/vitest-plugin/types" />
import { applyD1Migrations, env, SELF } from 'cloudflare:test';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

interface TestEnvWithMigrations extends Env {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
}

const ORIGIN = 'http://localhost:5173';
const TEAM_DOMAIN = 'https://toniboy.cloudflareaccess.com';
const CERTS_URL = `${TEAM_DOMAIN}/cdn-cgi/access/certs`;
const KEY_ID = 'itest-moderation-kid-1';
const PARAMS_JSON = JSON.stringify({ headline: 'Moderation', accentColor: '#FF5500' });

function toB64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/gu, '-')
    .replace(/\//gu, '_')
    .replace(/=+$/u, '');
}

const encJson = (v: unknown) => toB64Url(new TextEncoder().encode(JSON.stringify(v)));

async function signAdminJwt(privateKey: CryptoKey): Promise<string> {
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

function sendJson(
  path: string,
  method: 'POST' | 'PUT' | 'PATCH',
  body: unknown,
  hdrs: Record<string, string> = {},
) {
  return SELF.fetch(`${ORIGIN}${path}`, {
    method,
    headers: { 'content-type': 'application/json', origin: ORIGIN, ...hdrs },
    body: JSON.stringify(body),
  });
}

async function expectError(res: Response, status: number, code: string) {
  expect(res.status).toBe(status);
  expect(((await res.json()) as { error: { code: string } }).error.code).toBe(code);
}

async function seedPublishedStageAndScene(userKey: string, handle: string) {
  const seedRes = await sendJson('/api/v1/dev/seed-session', 'POST', { userKey, plan: 'free' });
  expect(seedRes.status).toBe(200);
  const cookie = (seedRes.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  const userId = ((await seedRes.json()) as { user: { id: string } }).user.id;
  const sceneId = `scn_${userKey}`;
  const stageProfileId = `stg_${userKey}`;
  const nowIso = '2026-12-03T08:00:00.000Z';

  await env.DB.batch([
    env.DB.prepare(
      `INSERT OR REPLACE INTO scenes (id, owner_id, preset_id, schema_version, title, parameters_json, status, remix_count, created_at, updated_at)
       VALUES (?, ?, 'preset_3d_tilt', 1, ?, ?, 'published', 0, ?, ?)`,
    ).bind(sceneId, userId, `Scene ${handle}`, PARAMS_JSON, nowIso, nowIso),
    env.DB.prepare(
      `INSERT OR REPLACE INTO stage_profiles (id, owner_id, handle, display_name, status, view_count, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'published', 0, ?, ?)`,
    ).bind(stageProfileId, userId, handle, `Creator ${handle}`, nowIso, nowIso),
    env.DB.prepare(
      `INSERT OR REPLACE INTO stage_blocks (id, profile_id, scene_id, grid_span, order_index, status, created_at)
       VALUES (?, ?, ?, '1x1', 0, 'published', ?)`,
    ).bind(`blk_${userKey}`, stageProfileId, sceneId, nowIso),
  ]);
  return { cookie, sceneId, stageProfileId, handle };
}

describe('Moderation API Integration (E5-S1-T2a, TC-036, TC-037, TC-038)', () => {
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

  beforeEach(async () => {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM abuse_reports'),
      env.DB.prepare('DELETE FROM rate_limit_buckets'),
      env.DB.prepare('DELETE FROM admin_audit_log'),
    ]);
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      return url === CERTS_URL ? Response.json({ keys: [publicJwk] }) : originalFetch(input, init);
    });
  });

  afterEach(() => vi.restoreAllMocks());

  it('TC-036: gửi báo cáo vi phạm tạo trạng thái open, không lưu IP thô và trả 429 ERR_RATE_LIMITED khi vượt 3 lượt/phút', async () => {
    const { stageProfileId, handle } = await seedPublishedStageAndScene('mod_tc036', 'mod-tc036');
    const ip = '198.51.100.77';

    for (let i = 0; i < 3; i += 1) {
      const body = {
        targetType: 'stage_profile',
        targetId: i === 0 ? handle : stageProfileId,
        reason: 'phishing',
        details: `Report #${i + 1}`,
      };
      const res = await sendJson('/api/v1/abuse-reports', 'POST', body, { 'cf-connecting-ip': ip });
      expect(res.status).toBe(201);
      const created = (await res.json()) as Record<string, unknown>;
      expect(created.status).toBe('open');
      expect(created.targetId).toBe(stageProfileId);
      expect(created.reporterFingerprintHash).toBeUndefined();
    }

    const body4 = { targetType: 'stage_profile', targetId: stageProfileId, reason: 'phishing' };
    await expectError(
      await sendJson('/api/v1/abuse-reports', 'POST', body4, { 'cf-connecting-ip': ip }),
      429,
      'ERR_RATE_LIMITED',
    );

    const row = await env.DB.prepare('SELECT reporter_fingerprint_hash FROM abuse_reports LIMIT 1').first<{
      reporter_fingerprint_hash: string;
    }>();
    expect(row?.reporter_fingerprint_hash).toMatch(/^[a-f0-9]{64}$/u);
    expect(row?.reporter_fingerprint_hash).not.toContain(ip);
  });

  it('TC-037 & TC-038: Admin suspend khóa ngay StageProfile & Scene, ghi admin_audit_log, chặn publish lại 403 ERR_RESOURCE_SUSPENDED và dismiss giữ nguyên target', async () => {
    const adminHdr = { 'Cf-Access-Jwt-Assertion': await signAdminJwt(privateKey) };
    const targetA = await seedPublishedStageAndScene('mod_tc037_a', 'mod-suspend-a');
    const targetB = await seedPublishedStageAndScene('mod_tc037_b', 'mod-dismiss-b');
    const createRep = async (body: unknown, ip: string) => {
      const res = await sendJson('/api/v1/abuse-reports', 'POST', body, { 'cf-connecting-ip': ip });
      expect(res.status).toBe(201);
      return ((await res.json()) as { id: string }).id;
    };

    const repStageId = await createRep(
      { targetType: 'stage_profile', targetId: targetA.handle, reason: 'phishing' },
      '203.0.113.1',
    );
    const repSceneId = await createRep(
      { targetType: 'scene', targetId: targetA.sceneId, reason: 'copyright' },
      '203.0.113.2',
    );
    const repDismissId = await createRep(
      { targetType: 'stage_profile', targetId: targetB.stageProfileId, reason: 'impersonation' },
      '203.0.113.3',
    );

    const queueRes = await SELF.fetch(`${ORIGIN}/api/v1/admin/abuse-reports?status=open`, {
      headers: adminHdr,
    });
    expect(queueRes.status).toBe(200);
    const queue = (await queueRes.json()) as { items: Array<{ id: string }> };
    expect(queue.items.map((item) => item.id)).toEqual([repStageId, repSceneId, repDismissId]);

    const resolve = (id: string, decision: 'suspend' | 'dismiss', resolutionNote: string) =>
      sendJson(`/api/v1/admin/abuse-reports/${id}/resolve`, 'POST', { decision, resolutionNote }, adminHdr);

    const suspendedStage = await resolve(repStageId, 'suspend', 'Confirmed phishing');
    expect(suspendedStage.status).toBe(200);
    expect(((await suspendedStage.json()) as { status: string }).status).toBe('actioned_suspended');
    expect((await resolve(repSceneId, 'suspend', 'DMCA confirmed')).status).toBe(200);
    await expectError(await resolve(repStageId, 'dismiss', 'Retry'), 400, 'ERR_BAD_REQUEST');

    expect((await resolve(repDismissId, 'dismiss', 'No violation')).status).toBe(200);
    expect((await SELF.fetch(`${ORIGIN}/api/v1/stage-profiles/public/${targetB.handle}`)).status).toBe(200);

    // TC-037: StageProfile A công khai & Remix Scene A bị khóa ngay (404), ghi đủ 3 dòng admin_audit_log:
    expect((await SELF.fetch(`${ORIGIN}/api/v1/stage-profiles/public/${targetA.handle}`)).status).toBe(404);
    expect(
      (await sendJson(`/api/v1/scenes/${targetA.sceneId}/remix`, 'POST', {}, { cookie: targetB.cookie }))
        .status,
    ).toBe(404);
    const audits = await env.DB.prepare('SELECT admin_email FROM admin_audit_log').all<{
      admin_email: string;
    }>();
    expect(audits.results).toHaveLength(3);
    expect(audits.results.every((row) => row.admin_email === 'admin@vibestage.test')).toBe(true);

    // TC-038: Chủ sở hữu thử publish lại StageProfile & Scene đã suspended -> 403 ERR_RESOURCE_SUSPENDED:
    const stageBody = { handle: targetA.handle, displayName: 'Retry', targetStatus: 'published', blocks: [] };
    await expectError(
      await sendJson('/api/v1/stage-profiles/me', 'PUT', stageBody, { cookie: targetA.cookie }),
      403,
      'ERR_RESOURCE_SUSPENDED',
    );
    const sceneBody = { targetStatus: 'published', title: 'Try Unsuspend' };
    await expectError(
      await sendJson(`/api/v1/scenes/${targetA.sceneId}`, 'PATCH', sceneBody, { cookie: targetA.cookie }),
      403,
      'ERR_RESOURCE_SUSPENDED',
    );
  });
});
