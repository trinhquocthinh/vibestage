/// <reference types="@cloudflare/vitest-plugin/types" />
import {
  applyD1Migrations,
  createExecutionContext,
  createScheduledController,
  env,
  waitOnExecutionContext,
} from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDrizzleStateCleanupRepository } from '../../src/features/billing/infrastructure/drizzleStateCleanupRepository.js';
import worker from '../../src/index.js';

interface TestEnvWithMigrations extends Env {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
  PUBLIC_BETA_OPENED_AT?: string;
}

const PARAMS_JSON = JSON.stringify({ headline: 'Cron Test', accentColor: '#FF5500' });

async function runScheduledAt(scheduledTime: number, publicBetaOpenedAt?: string) {
  const controller = createScheduledController({ scheduledTime, cron: '0 2 * * *' });
  const ctx = createExecutionContext();
  const runtimeEnv: TestEnvWithMigrations = {
    ...(env as TestEnvWithMigrations),
    ...(publicBetaOpenedAt ? { PUBLIC_BETA_OPENED_AT: publicBetaOpenedAt } : {}),
  };
  await worker.scheduled(controller, runtimeEnv, ctx);
  await waitOnExecutionContext(ctx);
}

describe('Scheduled Cron Cleanup 02:00 UTC Integration (E5-S3-T1, TC-057, TR-4)', () => {
  beforeAll(async () => {
    const testEnv = env as TestEnvWithMigrations;
    await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS);
  });

  it('TC-057: dọn đúng 6 nhóm dữ liệu hết hạn, hạ gói pro quá hạn, xóa R2 mồ côi > 24h nhưng giữ og_poster_r2_key & 0 lỗi FK', async () => {
    // Upload các object R2 trước, rồi đặt mốc cron chạy ở T + 25h để phân tách file cũ > 24h và file mới < 24h.
    const baseMs = Date.now();
    const cronMs = baseMs + 25 * 60 * 60 * 1000;
    const cronDate = new Date(cronMs);
    const cronIso = cronDate.toISOString();
    const oldQuotaDate = new Date(cronMs - 10 * 86_400_000).toISOString().slice(0, 10);
    const freshQuotaDate = new Date(cronMs - 2 * 86_400_000).toISOString().slice(0, 10);
    const oldRateEpoch = Math.floor((cronMs - 9 * 86_400_000) / 1000);
    const freshRateEpoch = Math.floor((cronMs - 2 * 86_400_000) / 1000);
    const oldEventDate = '2024-01-15';
    const freshEventDate = cronIso.slice(0, 10);
    const expiredIso = new Date(cronMs - 3_600_000).toISOString();
    const futureIso = new Date(cronMs + 10 * 86_400_000).toISOString();
    const nowSeedIso = new Date(baseMs).toISOString();

    const ogKey = 'og/prf_cron_exp.png';
    const posterKey = 'posters/scn_cron_free1.png';
    const mediaKey = 'media/usr_cron_exp.png';
    const oldOrphanKey = 'orphan/cron_old_unused.png';
    const freshOrphanKey = 'orphan/cron_fresh_uploading.png';

    // 1. Seed 4 object R2 cũ (khi Cron chạy ở +25h chúng đều đã > 24h):
    await Promise.all([
      env.MEDIA_BUCKET.put(ogKey, new Uint8Array([1, 2])),
      env.MEDIA_BUCKET.put(posterKey, new Uint8Array([3, 4])),
      env.MEDIA_BUCKET.put(mediaKey, new Uint8Array([5, 6])),
      env.MEDIA_BUCKET.put(oldOrphanKey, new Uint8Array([7, 8])),
    ]);

    // 2. Seed D1 cho cả 6 tác vụ Cron:
    await env.DB.batch([
      env.DB.prepare(
        "INSERT OR REPLACE INTO users (id, email, display_name, subscription_plan, subscription_expires_at, account_status, preferred_locale, accepted_terms_at, created_at, updated_at) VALUES ('usr_cron_exp', 'cron-exp@test.dev', 'Cron Expired', 'pro', ?, 'active', 'en', ?, ?, ?), ('usr_cron_active', 'cron-act@test.dev', 'Cron Active', 'pro', ?, 'active', 'en', ?, ?, ?)",
      ).bind(expiredIso, nowSeedIso, nowSeedIso, nowSeedIso, futureIso, nowSeedIso, nowSeedIso, nowSeedIso),
      env.DB.prepare(
        "INSERT OR REPLACE INTO daily_export_quotas (actor_key, utc_date, export_count, updated_at) VALUES ('g:old_cron', ?, 2, ?), ('g:new_cron', ?, 1, ?)",
      ).bind(oldQuotaDate, nowSeedIso, freshQuotaDate, nowSeedIso),
      env.DB.prepare(
        "INSERT OR REPLACE INTO rate_limit_buckets (bucket_key, window_start_epoch, hit_count) VALUES ('rl:old_cron', ?, 5), ('rl:new_cron', ?, 2)",
      ).bind(oldRateEpoch, freshRateEpoch),
      env.DB.prepare(
        "INSERT OR REPLACE INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES ('ses_cron_old', 'usr_cron_exp', 'hash_cron_old', ?, ?), ('ses_cron_new', 'usr_cron_active', 'hash_cron_new', ?, ?)",
      ).bind(expiredIso, nowSeedIso, futureIso, nowSeedIso),
      env.DB.prepare(
        "INSERT OR REPLACE INTO product_events (id, name, measurement_id, user_id, occurred_at, utc_date) VALUES ('pev_cron_old', 'preset_opened', 'm_old', NULL, '2024-01-15T00:00:00.000Z', ?), ('pev_cron_new', 'preset_opened', 'm_new', NULL, ?, ?)",
      ).bind(oldEventDate, nowSeedIso, freshEventDate),
      env.DB.prepare(
        "INSERT OR REPLACE INTO waitlist_signups (email, consented_at, ref) VALUES ('wait-cron@test.dev', ?, 'beta')",
      ).bind(nowSeedIso),
      env.DB.prepare(
        "INSERT OR REPLACE INTO stage_profiles (id, owner_id, handle, display_name, hide_footer_badge, og_poster_r2_key, status, view_count, created_at, updated_at) VALUES ('prf_cron_exp', 'usr_cron_exp', 'cron-expired-stage', 'Expired Stage', 1, ?, 'published', 9, ?, ?)",
      ).bind(ogKey, nowSeedIso, nowSeedIso),
      env.DB.prepare(
        `INSERT OR REPLACE INTO scenes (id, owner_id, preset_id, schema_version, title, parameters_json, allow_remix, status, remix_count, created_at, updated_at) VALUES
        ('scn_cron_free1', 'usr_cron_exp', 'preset_3d_tilt', 1, 'Free 1', ?, 1, 'published', 0, ?, ?),
        ('scn_cron_free2', 'usr_cron_exp', 'preset_3d_tilt', 1, 'Free 2', ?, 1, 'published', 0, ?, ?),
        ('scn_cron_free3', 'usr_cron_exp', 'preset_3d_tilt', 1, 'Free 3', ?, 1, 'published', 0, ?, ?),
        ('scn_cron_free4', 'usr_cron_exp', 'preset_3d_tilt', 1, 'Free 4', ?, 1, 'published', 0, ?, ?),
        ('scn_cron_pro', 'usr_cron_exp', 'preset_cube_showcase', 1, 'Pro Pub', ?, 1, 'published', 0, ?, ?),
        ('scn_cron_susp', 'usr_cron_exp', 'preset_cube_showcase', 1, 'Pro Susp', ?, 1, 'suspended', 0, ?, ?)`,
      ).bind(
        PARAMS_JSON,
        nowSeedIso,
        nowSeedIso,
        PARAMS_JSON,
        nowSeedIso,
        nowSeedIso,
        PARAMS_JSON,
        nowSeedIso,
        nowSeedIso,
        PARAMS_JSON,
        nowSeedIso,
        nowSeedIso,
        PARAMS_JSON,
        nowSeedIso,
        nowSeedIso,
        PARAMS_JSON,
        nowSeedIso,
        nowSeedIso,
      ),
      env.DB.prepare(
        "INSERT OR REPLACE INTO scene_posters (scene_id, r2_key, content_hash, width, height, updated_at) VALUES ('scn_cron_free1', ?, 'h1', 1080, 675, ?)",
      ).bind(posterKey, nowSeedIso),
      env.DB.prepare(
        "INSERT OR REPLACE INTO media_assets (id, owner_id, r2_key, mime_type, byte_size, width, height, created_at) VALUES ('med_cron_1', 'usr_cron_exp', ?, 'image/png', 100, 10, 10, ?)",
      ).bind(mediaKey, nowSeedIso),
      env.DB.prepare(
        `INSERT OR REPLACE INTO stage_blocks (id, profile_id, scene_id, grid_span, order_index, status, created_at) VALUES
        ('blk_c1', 'prf_cron_exp', 'scn_cron_free1', '1x1', 0, 'published', ?),
        ('blk_c2', 'prf_cron_exp', 'scn_cron_pro', '1x1', 1, 'published', ?),
        ('blk_c3', 'prf_cron_exp', 'scn_cron_free2', '1x1', 2, 'published', ?),
        ('blk_c4', 'prf_cron_exp', 'scn_cron_free3', '1x1', 3, 'published', ?),
        ('blk_c5', 'prf_cron_exp', 'scn_cron_free4', '1x1', 4, 'published', ?)`,
      ).bind(nowSeedIso, nowSeedIso, nowSeedIso, nowSeedIso, nowSeedIso),
    ]);

    // 3. Lần chạy 1 (chưa cấu hình PUBLIC_BETA_OPENED_AT): waitlist được giữ nguyên, 5 tác vụ kia chạy đầy đủ.
    await runScheduledAt(cronMs);

    expect(
      await env.DB.prepare(
        "SELECT actor_key FROM daily_export_quotas WHERE actor_key IN ('g:old_cron','g:new_cron')",
      ).all(),
    ).toMatchObject({ results: [{ actor_key: 'g:new_cron' }] });
    expect(
      await env.DB.prepare(
        "SELECT bucket_key FROM rate_limit_buckets WHERE bucket_key IN ('rl:old_cron','rl:new_cron')",
      ).all(),
    ).toMatchObject({ results: [{ bucket_key: 'rl:new_cron' }] });
    expect(
      await env.DB.prepare("SELECT id FROM sessions WHERE id IN ('ses_cron_old','ses_cron_new')").all(),
    ).toMatchObject({ results: [{ id: 'ses_cron_new' }] });
    expect(
      await env.DB.prepare("SELECT id FROM product_events WHERE id IN ('pev_cron_old','pev_cron_new')").all(),
    ).toMatchObject({ results: [{ id: 'pev_cron_new' }] });
    expect(
      await env.DB.prepare("SELECT email FROM waitlist_signups WHERE email = 'wait-cron@test.dev'").first(),
    ).toEqual({ email: 'wait-cron@test.dev' });

    // Kiểm tra hạ gói user quá hạn & giữ nguyên user pro còn hạn:
    expect(
      await env.DB.prepare(
        "SELECT subscription_plan, subscription_expires_at FROM users WHERE id = 'usr_cron_exp'",
      ).first(),
    ).toEqual({ subscription_plan: 'free', subscription_expires_at: null });
    expect(
      await env.DB.prepare("SELECT subscription_plan FROM users WHERE id = 'usr_cron_active'").first(),
    ).toEqual({ subscription_plan: 'pro' });
    expect(
      await env.DB.prepare("SELECT hide_footer_badge FROM stage_profiles WHERE id = 'prf_cron_exp'").first(),
    ).toEqual({ hide_footer_badge: 0 });
    expect(await env.DB.prepare("SELECT status FROM scenes WHERE id = 'scn_cron_pro'").first()).toEqual({
      status: 'archived_by_downgrade',
    });
    expect(await env.DB.prepare("SELECT status FROM scenes WHERE id = 'scn_cron_susp'").first()).toEqual({
      status: 'suspended',
    });
    const blockStatuses = await env.DB.prepare(
      "SELECT id, status FROM stage_blocks WHERE profile_id = 'prf_cron_exp' ORDER BY order_index ASC",
    ).all();
    expect(blockStatuses.results).toEqual([
      { id: 'blk_c1', status: 'published' },
      { id: 'blk_c2', status: 'archived_by_downgrade' },
      { id: 'blk_c3', status: 'published' },
      { id: 'blk_c4', status: 'published' },
      { id: 'blk_c5', status: 'archived_by_downgrade' },
    ]);

    // Kiểm tra R2: object mồ côi cũ > 24h đã xóa; giữ nguyên 100% og_poster_r2_key, scene_posters, media_assets!
    expect(await env.MEDIA_BUCKET.head(oldOrphanKey)).toBeNull();
    expect(await env.MEDIA_BUCKET.head(ogKey)).not.toBeNull();
    expect(await env.MEDIA_BUCKET.head(posterKey)).not.toBeNull();
    expect(await env.MEDIA_BUCKET.head(mediaKey)).not.toBeNull();

    // 4. Lần chạy 2 tại thời điểm hiện tại (+10s, object mới < 24h được bảo toàn + waitlist quá 6 tháng bị xóa):
    await env.MEDIA_BUCKET.put(freshOrphanKey, new Uint8Array([9, 9]));
    await runScheduledAt(Date.now() + 10_000, '2025-01-01T00:00:00.000Z');
    expect(await env.MEDIA_BUCKET.head(freshOrphanKey)).not.toBeNull();
    expect(
      await env.DB.prepare("SELECT email FROM waitlist_signups WHERE email = 'wait-cron@test.dev'").first(),
    ).toBeNull();

    // 5. Xác nhận toàn vẹn khóa ngoại sau toàn bộ tác vụ Cron:
    const fkCheck = await env.DB.prepare('PRAGMA foreign_key_check').all();
    expect(fkCheck.results).toEqual([]);
  });

  it('chống TOCTOU race condition: không hạ gói hoặc lưu trữ cảnh/khối khi user vừa gia hạn Pro trước khi batch chạy', async () => {
    const nowIso = '2026-12-03T02:00:00.000Z';
    await env.DB.batch([
      env.DB.prepare(
        "INSERT OR REPLACE INTO users (id, email, display_name, subscription_plan, subscription_expires_at, account_status, preferred_locale, accepted_terms_at, created_at, updated_at) VALUES ('usr_raced_pro', 'raced@test.dev', 'Renewed Pro', 'pro', NULL, 'active', 'en', ?, ?, ?)",
      ).bind(nowIso, nowIso, nowIso),
      env.DB.prepare(
        "INSERT OR REPLACE INTO stage_profiles (id, owner_id, handle, display_name, hide_footer_badge, og_poster_r2_key, status, view_count, created_at, updated_at) VALUES ('prf_raced', 'usr_raced_pro', 'raced-pro-stage', 'Raced Stage', 1, NULL, 'published', 2, ?, ?)",
      ).bind(nowIso, nowIso),
      env.DB.prepare(
        "INSERT OR REPLACE INTO scenes (id, owner_id, preset_id, schema_version, title, parameters_json, allow_remix, status, remix_count, created_at, updated_at) VALUES ('scn_raced_pro', 'usr_raced_pro', 'preset_cube_showcase', 1, 'Renewed Pro Scene', ?, 1, 'published', 0, ?, ?)",
      ).bind(PARAMS_JSON, nowIso, nowIso),
      env.DB.prepare(
        "INSERT OR REPLACE INTO stage_blocks (id, profile_id, scene_id, grid_span, order_index, status, created_at) VALUES ('blk_raced_1', 'prf_raced', 'scn_raced_pro', '1x1', 0, 'published', ?)",
      ).bind(nowIso),
    ]);

    const repo = createDrizzleStateCleanupRepository(env.DB);
    const outcome = await repo.downgradeExpiredProUser({
      userId: 'usr_raced_pro',
      blockIdsToArchive: ['blk_raced_1'],
      nowIso,
    });
    expect(outcome).toEqual({ downgraded: false, archivedScenes: 0, archivedBlocks: 0 });
    expect(
      await env.DB.prepare("SELECT subscription_plan FROM users WHERE id = 'usr_raced_pro'").first(),
    ).toEqual({ subscription_plan: 'pro' });
    expect(
      await env.DB.prepare("SELECT hide_footer_badge FROM stage_profiles WHERE id = 'prf_raced'").first(),
    ).toEqual({ hide_footer_badge: 1 });
    expect(await env.DB.prepare("SELECT status FROM scenes WHERE id = 'scn_raced_pro'").first()).toEqual({
      status: 'published',
    });
    expect(await env.DB.prepare("SELECT status FROM stage_blocks WHERE id = 'blk_raced_1'").first()).toEqual({
      status: 'published',
    });
  });
});
