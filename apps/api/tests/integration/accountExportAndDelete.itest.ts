/// <reference types="@cloudflare/vitest-plugin/types" />
import { applyD1Migrations, env, SELF } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';

interface TestEnvWithMigrations extends Env {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
}

const ORIGIN = 'http://localhost:5173';
const PARAMS_JSON = JSON.stringify({ headline: 'Original', accentColor: '#FF5500' });

function sendJson(path: string, method: 'POST' | 'DELETE', body: unknown, cookie?: string) {
  return SELF.fetch(`${ORIGIN}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      origin: ORIGIN,
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify(body),
  });
}

async function seedUserWithAssets(userKey: string, handle: string) {
  const res = await sendJson('/api/v1/dev/seed-session', 'POST', { userKey, plan: 'free' });
  expect(res.status).toBe(200);
  const cookie = (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  const seededUser = ((await res.json()) as { user: { id: string; email: string } }).user;
  const userId = seededUser.id;
  const email = seededUser.email;
  const now = '2026-12-03T09:00:00.000Z';
  const sceneId = `scn_${userKey}`;
  const profileId = `prf_${userKey}`;
  const ogKey = `og/${profileId}.png`;
  const posterKey = `posters/${sceneId}.png`;
  const mediaKeys = [`media/${userKey}_1.png`, `media/${userKey}_2.webp`];

  await env.DB.batch([
    env.DB.prepare(
      "INSERT OR REPLACE INTO oauth_identities (id, user_id, provider, provider_subject, created_at) VALUES (?, ?, 'github', ?, ?)",
    ).bind(`oid_${userKey}`, userId, `secret_sub_${userKey}`, now),
    env.DB.prepare(
      "INSERT OR REPLACE INTO scenes (id, owner_id, preset_id, schema_version, title, parameters_json, allow_remix, status, remix_count, created_at, updated_at) VALUES (?, ?, 'preset_3d_tilt', 1, ?, ?, 1, 'published', 0, ?, ?)",
    ).bind(sceneId, userId, `Scene ${userKey}`, PARAMS_JSON, now, now),
    env.DB.prepare(
      "INSERT OR REPLACE INTO scene_posters (scene_id, r2_key, content_hash, width, height, updated_at) VALUES (?, ?, 'hash123', 1080, 675, ?)",
    ).bind(sceneId, posterKey, now),
    env.DB.prepare(
      "INSERT OR REPLACE INTO stage_profiles (id, owner_id, handle, display_name, bio, hide_footer_badge, og_poster_r2_key, status, view_count, created_at, updated_at) VALUES (?, ?, ?, ?, 'Bio', 0, ?, 'published', 4, ?, ?)",
    ).bind(profileId, userId, handle, `Creator ${userKey}`, ogKey, now, now),
    env.DB.prepare(
      "INSERT OR REPLACE INTO stage_blocks (id, profile_id, scene_id, grid_span, order_index, status, created_at) VALUES (?, ?, ?, '1x1', 0, 'published', ?)",
    ).bind(`blk_${userKey}`, profileId, sceneId, now),
    env.DB.prepare(
      "INSERT OR REPLACE INTO media_assets (id, owner_id, r2_key, mime_type, byte_size, width, height, created_at) VALUES (?, ?, ?, 'image/png', 1024, 200, 200, ?), (?, ?, ?, 'image/webp', 2048, 400, 400, ?)",
    ).bind(`med_${userKey}_1`, userId, mediaKeys[0], now, `med_${userKey}_2`, userId, mediaKeys[1], now),
    env.DB.prepare(
      "INSERT OR REPLACE INTO daily_export_quotas (actor_key, utc_date, export_count, updated_at) VALUES (?, '2026-12-03', 2, ?)",
    ).bind(`u:${userId}`, now),
    env.DB.prepare(
      "INSERT OR REPLACE INTO product_events (id, name, measurement_id, user_id, occurred_at, utc_date) VALUES (?, 'scene_saved', ?, ?, ?, '2026-12-03')",
    ).bind(`pev_${userKey}`, `m_${userKey}`, userId, now),
    env.DB.prepare(
      "INSERT OR REPLACE INTO waitlist_signups (email, consented_at, ref) VALUES (?, ?, 'pricing')",
    ).bind(email.toUpperCase(), now),
  ]);

  await Promise.all([
    env.MEDIA_BUCKET.put(ogKey, new Uint8Array([1, 2, 3])),
    env.MEDIA_BUCKET.put(posterKey, new Uint8Array([4, 5, 6])),
    env.MEDIA_BUCKET.put(mediaKeys[0]!, new Uint8Array([7, 8])),
    env.MEDIA_BUCKET.put(mediaKeys[1]!, new Uint8Array([9, 10])),
  ]);

  return { cookie, userId, email, sceneId, profileId, handle, ogKey, posterKey, mediaKeys };
}

describe('Account Export JSON & Permanent Delete Integration (E5-S2-T1, TC-039, TC-040)', () => {
  beforeAll(async () => {
    const testEnv = env as TestEnvWithMigrations;
    await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS);
  });

  it('TC-039: GET /api/v1/accounts/me/export trả đúng dữ liệu A, không lẫn B, không lộ tokenHash/providerSubject và chặn 401 khi chưa đăng nhập', async () => {
    expect((await SELF.fetch(`${ORIGIN}/api/v1/accounts/me/export`)).status).toBe(401);

    const userA = await seedUserWithAssets('e5s2_exp_a', 'alice-export-39');
    const userB = await seedUserWithAssets('e5s2_exp_b', 'bob-export-39');

    const res = await SELF.fetch(`${ORIGIN}/api/v1/accounts/me/export`, {
      headers: { cookie: userA.cookie },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-disposition')).toContain('vibestage-account-export.json');
    expect(res.headers.get('cache-control')).toBe('no-store');

    const rawText = await res.text();
    expect(rawText).not.toContain(`secret_sub_e5s2_exp_a`);
    expect(rawText).not.toContain('tokenHash');
    expect(rawText).not.toContain('providerSubject');
    expect(rawText).not.toContain(userB.userId);
    expect(rawText).not.toContain(userB.handle);

    const data = JSON.parse(rawText) as {
      account: {
        id: string;
        preferredLocale: string;
        avatarUrl: string | null;
        subscriptionExpiresAt: string | null;
      };
      stageProfile: { handle: string; viewCount: number; blocks: unknown[] } | null;
      scenes: Array<{ id: string; posterR2Key: string | null }>;
      mediaAssets: unknown[];
      oauthProviders: Array<{ provider: string }>;
    };
    expect(data.account.id).toBe(userA.userId);
    expect(data.account.preferredLocale).toBe('en');
    expect(data.account.avatarUrl).toBeNull();
    expect(data.account.subscriptionExpiresAt).toBeNull();
    expect(data.stageProfile?.handle).toBe(userA.handle);
    expect(data.stageProfile?.viewCount).toBe(4);
    expect(data.stageProfile?.blocks).toHaveLength(1);
    expect(data.scenes[0]?.posterR2Key).toBe(userA.posterKey);
    expect(data.mediaAssets).toHaveLength(2);
    expect(data.oauthProviders).toEqual([expect.objectContaining({ provider: 'github' })]);
  });

  it('TC-040: DELETE /api/v1/accounts/me chặn 401/422; nhập "DELETE" xóa sạch D1 (gồm waitlist) + R2 của A nhưng bảo toàn cảnh B1 & set source_scene_id = NULL', async () => {
    const unauth = await sendJson('/api/v1/accounts/me', 'DELETE', { confirmationText: 'DELETE' });
    expect(unauth.status).toBe(401);

    const userA = await seedUserWithAssets('e5s2_del_a', 'alice-delete-40');
    const userB = await seedUserWithAssets('e5s2_del_b', 'bob-remix-40');

    // User B remix cảnh gốc S1 của A tạo bản ghi scene_remixes trỏ tới cảnh B1 (và poster R2 riêng của B):
    await env.DB.prepare(
      "INSERT INTO scene_remixes (id, source_scene_id, remixed_scene_id, remixer_user_id, created_at) VALUES ('rmx_tc040', ?, ?, ?, '2026-12-03T09:10:00.000Z')",
    )
      .bind(userA.sceneId, userB.sceneId, userB.userId)
      .run();

    // Sai chuỗi xác nhận -> 422 ERR_DELETE_CONFIRMATION_MISMATCH, dữ liệu & R2 giữ nguyên:
    for (const bad of ['delete', 'DELETE ']) {
      const badRes = await sendJson('/api/v1/accounts/me', 'DELETE', { confirmationText: bad }, userA.cookie);
      expect(badRes.status).toBe(422);
      expect(((await badRes.json()) as { error: { code: string } }).error.code).toBe(
        'ERR_DELETE_CONFIRMATION_MISMATCH',
      );
    }
    expect(await env.MEDIA_BUCKET.get(userA.ogKey)).not.toBeNull();

    // Nhập đúng "DELETE" -> 200 { deleted: true }, xóa cookie vs_session, xóa sạch D1 & R2 của A:
    const delRes = await sendJson(
      '/api/v1/accounts/me',
      'DELETE',
      { confirmationText: 'DELETE' },
      userA.cookie,
    );
    expect(delRes.status).toBe(200);
    expect(await delRes.json()).toEqual({ deleted: true });
    expect(delRes.headers.get('set-cookie') ?? '').toContain('vs_session=;');
    expect(delRes.headers.get('set-cookie') ?? '').toContain('Max-Age=0');

    const sessionAfter = await SELF.fetch(`${ORIGIN}/api/v1/auth/session`, {
      headers: { cookie: userA.cookie },
    });
    expect(sessionAfter.status).toBe(200);
    expect(((await sessionAfter.json()) as { authenticated: boolean }).authenticated).toBe(false);
    expect((await SELF.fetch(`${ORIGIN}/api/v1/stage-profiles/public/${userA.handle}`)).status).toBe(404);

    // Kiểm tra toàn bộ bảng D1 của A trống sạch & product_events.user_id thành NULL:
    expect(await env.DB.prepare('SELECT id FROM users WHERE id = ?').bind(userA.userId).first()).toBeNull();
    expect(
      await env.DB.prepare('SELECT id FROM scenes WHERE owner_id = ?').bind(userA.userId).first(),
    ).toBeNull();
    expect(
      await env.DB.prepare('SELECT actor_key FROM daily_export_quotas WHERE actor_key = ?')
        .bind(`u:${userA.userId}`)
        .first(),
    ).toBeNull();
    expect(
      await env.DB.prepare('SELECT email FROM waitlist_signups WHERE LOWER(email) = LOWER(?)')
        .bind(userA.email)
        .first(),
    ).toBeNull();
    const evRow = await env.DB.prepare(
      "SELECT user_id FROM product_events WHERE id = 'pev_e5s2_del_a'",
    ).first<{
      user_id: string | null;
    }>();
    expect(evRow?.user_id).toBeNull();

    // Kiểm tra toàn bộ 4 R2 objects của A đã bị xóa sạch:
    for (const key of [userA.ogKey, userA.posterKey, ...userA.mediaKeys]) {
      expect(await env.MEDIA_BUCKET.get(key)).toBeNull();
    }

    // Bảo toàn hoàn toàn cảnh B1 + poster R2 của B và scene_remixes.source_scene_id thành NULL:
    const rmxRow = await env.DB.prepare(
      "SELECT source_scene_id, remixed_scene_id FROM scene_remixes WHERE id = 'rmx_tc040'",
    ).first<{ source_scene_id: string | null; remixed_scene_id: string }>();
    expect(rmxRow).toEqual({ source_scene_id: null, remixed_scene_id: userB.sceneId });
    expect(
      await env.DB.prepare('SELECT id FROM scenes WHERE id = ?').bind(userB.sceneId).first(),
    ).not.toBeNull();
    expect(await env.MEDIA_BUCKET.get(userB.posterKey)).not.toBeNull();
  });

  it('F-28: bấm Upgrade to Pro gửi pro_intent_clicked 2 lần chỉ lưu 1 bản ghi/tài khoản và /api/v1/auth/session trả proIntentRecorded=true', async () => {
    const member = await seedUserWithAssets('e5s2_pro_intent', 'pro-intent-user');
    const before = (await (
      await SELF.fetch(`${ORIGIN}/api/v1/auth/session`, { headers: { cookie: member.cookie } })
    ).json()) as { proIntentRecorded?: boolean };
    expect(before.proIntentRecorded).toBeUndefined();

    const payload = {
      events: [{ name: 'pro_intent_clicked', occurredAtMs: Date.now(), props: { ref: 'settings' } }],
    };
    expect((await sendJson('/api/v1/events', 'POST', payload, member.cookie)).status).toBe(202);
    expect((await sendJson('/api/v1/events', 'POST', payload, member.cookie)).status).toBe(202);

    const row = await env.DB.prepare(
      "SELECT COUNT(*) AS cnt FROM product_events WHERE user_id = ? AND name = 'pro_intent_clicked'",
    )
      .bind(member.userId)
      .first<{ cnt: number }>();
    expect(row?.cnt).toBe(1);

    const after = (await (
      await SELF.fetch(`${ORIGIN}/api/v1/auth/session`, { headers: { cookie: member.cookie } })
    ).json()) as { proIntentRecorded?: boolean };
    expect(after.proIntentRecorded).toBe(true);
  });
});
