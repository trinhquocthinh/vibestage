/// <reference types="@cloudflare/vitest-plugin/types" />
import { applyD1Migrations, env, SELF } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';

interface TestEnvWithMigrations extends Env {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
}

const ORIGIN = 'http://localhost:5173';
const PARAMS = {
  headline: 'Middleware Guard',
  roleTag: 'E3-S1-T3',
  accentColor: '#FF5500',
  lightIntensity: 0.9,
  tiltDepth: 0.7,
};

function makeWebp(size = 32): Uint8Array {
  const b = new Uint8Array(size);
  b.set([0x52, 0x49, 0x46, 0x46, 0x18, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x58], 0);
  b[24] = 1079 & 0xff;
  b[25] = 1079 >> 8;
  b[27] = 1079 & 0xff;
  b[28] = 1079 >> 8;
  return b;
}

async function seedUser(userKey: string) {
  const res = await SELF.fetch(`${ORIGIN}/api/v1/dev/seed-session`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ userKey, plan: 'free' }),
  });
  expect(res.status).toBe(200);
  const body = (await res.json()) as { user: { id: string } };
  const cookie = (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  return { userId: body.user.id, cookie };
}

describe('CSRF Origin Guard, SessionAuth Middleware & Dynamic QuotaPolicy (E3-S1-T3)', () => {
  beforeAll(async () => {
    const testEnv = env as TestEnvWithMigrations;
    await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS);
  });

  it('chặn 403 cross-origin ở mọi route ghi, miễn trừ GET & webhooks, và áp bodyLimit 256 KB ([INFO-E2-01], [LOW-E2-01])', async () => {
    const writeEndpoints = [
      ['/api/v1/scenes', 'POST', { presetId: 'preset_3d_tilt', title: 'X', parameters: PARAMS }],
      ['/api/v1/scenes/scn_x', 'PATCH', { title: 'Y' }],
      ['/api/v1/social-exports/authorize', 'POST', { presetId: 'preset_3d_tilt' }],
      ['/api/v1/events', 'POST', { events: [{ name: 'preset_opened', occurredAtMs: 1_764_460_800_000 }] }],
    ] as const;

    for (const [path, method, payload] of writeEndpoints) {
      for (const badHeaders of [
        { origin: 'https://evil.example' },
        { origin: 'null' },
        { 'sec-fetch-site': 'cross-site' },
        { 'sec-fetch-site': 'same-site' },
        { referer: 'https://evil.example/form' },
      ]) {
        const res = await SELF.fetch(`${ORIGIN}${path}`, {
          method,
          headers: { 'content-type': 'application/json', ...badHeaders },
          body: JSON.stringify(payload),
        });
        expect(res.status).toBe(403);
        expect(((await res.json()) as { error: { code: string } }).error.code).toBe('ERR_BAD_REQUEST');
      }
    }

    const getRes = await SELF.fetch(`${ORIGIN}/api/v1/scene-presets`, {
      headers: { origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' },
    });
    expect(getRes.status).toBe(200);

    const webhookRes = await SELF.fetch(`${ORIGIN}/api/v1/webhooks/polar`, {
      method: 'POST',
      headers: { origin: 'https://polar.sh', 'sec-fetch-site': 'cross-site' },
      body: '{}',
    });
    expect(webhookRes.status).toBe(404);

    const oversizedEvents = await SELF.fetch(`${ORIGIN}/api/v1/events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, 'sec-fetch-site': 'same-origin' },
      body: JSON.stringify({
        events: [
          { name: 'preset_opened', occurredAtMs: 1_764_460_800_000, props: { ref: 'x'.repeat(300_000) } },
        ],
      }),
    });
    expect(oversizedEvents.status).toBe(413);
    expect(((await oversizedEvents.json()) as { error: { code: string } }).error.code).toBe(
      'ERR_BAD_REQUEST',
    );
  });

  it('sessionAuth ép actor từ vs_session, bỏ qua body giả và chặn tài khoản bị suspended (BR-018)', async () => {
    const userA = await seedUser('e3s1t3_auth_a');
    const createRes = await SELF.fetch(`${ORIGIN}/api/v1/scenes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: userA.cookie, origin: ORIGIN },
      body: JSON.stringify({
        actorId: 'usr_forged',
        ownerId: 'usr_forged',
        subscriptionPlan: 'pro',
        presetId: 'preset_3d_tilt',
        title: 'Bound By Middleware',
        parameters: PARAMS,
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { id: string; ownerId: string };
    expect(created.ownerId).toBe(userA.userId);

    await env.DB.prepare("UPDATE users SET account_status = 'suspended' WHERE id = ?")
      .bind(userA.userId)
      .run();
    const lockedRes = await SELF.fetch(`${ORIGIN}/api/v1/scenes/${created.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie: userA.cookie, origin: ORIGIN },
      body: JSON.stringify({ title: 'After Suspend' }),
    });
    expect(lockedRes.status).toBe(403);
    expect(((await lockedRes.json()) as { error: { code: string } }).error.code).toBe(
      'ERR_ACCOUNT_SUSPENDED',
    );
  });

  it('tạo idx_events_user_name và đọc động quota_policies cho social-exports lẫn maxUploadBytes (BR-012, [LOW-E2-02])', async () => {
    const idxRow = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_events_user_name'",
    ).first<{ name: string }>();
    expect(idxRow?.name).toBe('idx_events_user_name');

    const member = await seedUser('e3s1t3_quota_free');
    const scnRes = await SELF.fetch(`${ORIGIN}/api/v1/scenes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: member.cookie, origin: ORIGIN },
      body: JSON.stringify({ presetId: 'preset_3d_tilt', title: 'Quota Poster', parameters: PARAMS }),
    });
    const scene = (await scnRes.json()) as { id: string };

    await env.DB.prepare(
      "UPDATE quota_policies SET max_daily_social_exports = 1, max_carousel_slides = 3 WHERE plan = 'guest'",
    ).run();
    await env.DB.prepare("UPDATE quota_policies SET max_upload_bytes = 24 WHERE plan = 'free'").run();

    try {
      const okAuth = await SELF.fetch(`${ORIGIN}/api/v1/social-exports/authorize`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN },
        body: JSON.stringify({ presetId: 'preset_3d_tilt', slideCount: 1 }),
      });
      expect(okAuth.status).toBe(200);
      expect(((await okAuth.json()) as { remainingDailyQuota: number }).remainingDailyQuota).toBe(1);

      const overSlides = await SELF.fetch(`${ORIGIN}/api/v1/social-exports/authorize`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN },
        body: JSON.stringify({ presetId: 'preset_3d_tilt', slideCount: 4 }),
      });
      expect(overSlides.status).toBe(422);
      expect(((await overSlides.json()) as { error: { code: string } }).error.code).toBe(
        'ERR_CAROUSEL_SLIDE_LIMIT',
      );

      const form = new FormData();
      form.set('targetStatus', 'published');
      form.set('poster', new File([makeWebp(32)], 'poster.webp', { type: 'image/webp' }));
      const overUpload = await SELF.fetch(`${ORIGIN}/api/v1/scenes/${scene.id}`, {
        method: 'PATCH',
        headers: { cookie: member.cookie, origin: ORIGIN },
        body: form,
      });
      expect(overUpload.status).toBe(413);
      expect(((await overUpload.json()) as { error: { code: string } }).error.code).toBe(
        'ERR_MEDIA_TOO_LARGE',
      );
    } finally {
      await env.DB.prepare(
        "UPDATE quota_policies SET max_daily_social_exports = 3, max_carousel_slides = 10 WHERE plan = 'guest'",
      ).run();
      await env.DB.prepare("UPDATE quota_policies SET max_upload_bytes = 5242880 WHERE plan = 'free'").run();
    }
  });
});
