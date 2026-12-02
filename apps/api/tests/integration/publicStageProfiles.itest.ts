/// <reference types="@cloudflare/vitest-plugin/types" />
import { applyD1Migrations, env, SELF } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';

interface TestEnvWithMigrations extends Env {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
}

const ORIGIN = 'https://vibestage-sit.toniboy.io.vn';
const PARAMS_JSON = JSON.stringify({ headline: 'Public 3D', accentColor: '#FF5500' });
const NOW = '2026-12-01T00:00:00.000Z';

async function seedSession(userKey: string, plan: 'free' | 'pro') {
  const res = await SELF.fetch(`${ORIGIN}/api/v1/dev/seed-session`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ userKey, plan }),
  });
  expect(res.status).toBe(200);
  const cookie = (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  const payload = (await res.json()) as { user: { id: string } };
  return { cookie, userId: payload.user.id };
}

async function insertScene(
  id: string,
  ownerId: string,
  status: 'published' | 'draft' | 'archived_by_downgrade' | 'suspended',
  posterKey?: string,
  presetId = 'preset_3d_tilt',
) {
  await env.DB.prepare(
    `INSERT OR REPLACE INTO scenes (id, owner_id, preset_id, schema_version, title, parameters_json, status, remix_count, created_at, updated_at)
     VALUES (?, ?, ?, 1, ?, ?, ?, 0, ?, ?)`,
  )
    .bind(id, ownerId, presetId, `Scene ${id}`, PARAMS_JSON, status, NOW, NOW)
    .run();
  if (posterKey) {
    await env.DB.prepare(
      `INSERT OR REPLACE INTO scene_posters (scene_id, r2_key, content_hash, width, height, updated_at)
       VALUES (?, ?, 'hash123', 1200, 675, ?)`,
    )
      .bind(id, posterKey, NOW)
      .run();
  }
}

async function insertProfile(
  id: string,
  ownerId: string,
  handle: string,
  displayName: string,
  status: 'draft' | 'published' | 'suspended',
  ogPosterR2Key: string | null = null,
) {
  await env.DB.prepare(
    `INSERT OR REPLACE INTO stage_profiles (id, owner_id, handle, display_name, bio, hide_footer_badge, og_poster_r2_key, status, view_count, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'Bio "<b>safe</b>"', 0, ?, ?, 0, ?, ?)`,
  )
    .bind(id, ownerId, handle, displayName, ogPosterR2Key, status, NOW, NOW)
    .run();
}

async function insertBlock(
  id: string,
  profileId: string,
  sceneId: string,
  orderIndex: number,
  status: 'published' | 'archived_by_downgrade' = 'published',
) {
  await env.DB.prepare(
    `INSERT OR REPLACE INTO stage_blocks (id, profile_id, scene_id, grid_span, order_index, target_url, status, created_at)
     VALUES (?, ?, ?, '2x1', ?, 'https://github.com/minh', ?, ?)`,
  )
    .bind(id, profileId, sceneId, orderIndex, status, NOW)
    .run();
}

describe('Public Stage Profile API & OG HTML Injector (E4-S2-T1, TC-026, TC-041, TC-042)', () => {
  beforeAll(async () => {
    const testEnv = env as TestEnvWithMigrations;
    await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS);
  });

  it('TC-026: trả 404 ERR_STAGE_NOT_AVAILABLE khi không tồn tại, draft, suspended, chủ suspended hoặc mọi khối đều bị ẩn', async () => {
    const owner = await seedSession('pub_tc026_owner', 'free');
    const banned = await seedSession('pub_tc026_banned', 'free');
    await insertScene('scn_pub_ok', owner.userId, 'published');
    await insertScene('scn_pub_draft', owner.userId, 'draft');
    await insertScene('scn_banned_ok', banned.userId, 'published');

    await insertProfile('prf_draft', owner.userId, 'draft-stage', 'D', 'draft');
    await insertBlock('blk_draft_1', 'prf_draft', 'scn_pub_ok', 0);

    await insertProfile('prf_susp', owner.userId, 'susp-stage', 'S', 'suspended');
    await insertBlock('blk_susp_1', 'prf_susp', 'scn_pub_ok', 0);

    await insertProfile('prf_all_hidden', owner.userId, 'hidden-stage', 'H', 'published');
    await insertBlock('blk_hidden_1', 'prf_all_hidden', 'scn_pub_draft', 0);
    await insertBlock('blk_hidden_2', 'prf_all_hidden', 'scn_pub_ok', 1, 'archived_by_downgrade');

    await insertProfile('prf_banned', banned.userId, 'banned-stage', 'B', 'published');
    await insertBlock('blk_banned_1', 'prf_banned', 'scn_banned_ok', 0);
    await env.DB.prepare("UPDATE users SET account_status = 'suspended' WHERE id = ?")
      .bind(banned.userId)
      .run();

    for (const handle of ['missing-handle', 'draft-stage', 'susp-stage', 'hidden-stage', 'banned-stage']) {
      const res = await SELF.fetch(`${ORIGIN}/api/v1/stage-profiles/public/${handle}`);
      expect(res.status).toBe(404);
      const body = (await res.json()) as { error: { code: string } };
      expect(body.error.code).toBe('ERR_STAGE_NOT_AVAILABLE');
    }
  });

  it('TC-041 & TC-042: đếm view_count ẩn danh không lưu cookie/PII, lọc khối draft, bỏ qua prefetch & cách ly thống kê chủ sở hữu', async () => {
    const userA = await seedSession('pub_tc041_a', 'free');
    const userB = await seedSession('pub_tc041_b', 'free');
    await insertScene('scn_a_live', userA.userId, 'published', 'posters/scn_a_live/p1.webp');
    await insertScene('scn_a_draft', userA.userId, 'draft');
    await insertProfile(
      'prf_a_live',
      userA.userId,
      'minh-design',
      'Minh"><script>alert(1)</script>',
      'published',
      'og-posters/prf_a_live/og.webp',
    );
    await insertBlock('blk_a_1', 'prf_a_live', 'scn_a_live', 0);
    await insertBlock('blk_a_2', 'prf_a_live', 'scn_a_draft', 1);

    const r1 = await SELF.fetch(`${ORIGIN}/api/v1/stage-profiles/public/MINH-DESIGN`);
    expect(r1.status).toBe(200);
    expect(r1.headers.get('cache-control')).toBe('no-store');
    expect(r1.headers.get('set-cookie')).toBeNull();
    const body1 = (await r1.json()) as Record<string, unknown> & { blocks: { sceneId: string }[] };
    expect(body1.blocks.map((b) => b.sceneId)).toEqual(['scn_a_live']);
    expect('ownerId' in body1).toBe(false);
    expect('email' in body1).toBe(false);

    const r2 = await SELF.fetch(`${ORIGIN}/api/v1/stage-profiles/public/minh-design`);
    expect(r2.status).toBe(200);

    const rPrefetch = await SELF.fetch(`${ORIGIN}/api/v1/stage-profiles/public/minh-design`, {
      headers: { 'Sec-Purpose': 'prefetch' },
    });
    expect(rPrefetch.status).toBe(200);

    const meA = (await (
      await SELF.fetch(`${ORIGIN}/api/v1/stage-profiles/me`, { headers: { cookie: userA.cookie } })
    ).json()) as { profileViews: number };
    expect(meA.profileViews).toBe(2);

    const meB = (await (
      await SELF.fetch(`${ORIGIN}/api/v1/stage-profiles/me`, { headers: { cookie: userB.cookie } })
    ).json()) as { profile: unknown; profileViews: number };
    expect(meB.profile).toBeNull();
    expect(meB.profileViews).toBe(0);

    // Kiểm tra Worker OpenGraph HTML injector GET /stages/:handle (không tăng view_count).
    const htmlRes = await SELF.fetch(`${ORIGIN}/stages/minh-design`);
    expect(htmlRes.status).toBe(200);
    expect(htmlRes.headers.get('content-type')).toContain('text/html');
    expect(htmlRes.headers.get('cache-control')).toBe('no-store');
    expect(htmlRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(htmlRes.headers.get('x-frame-options')).toBe('DENY');
    expect(htmlRes.headers.get('content-security-policy')).toBeTruthy();
    expect(htmlRes.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    const html = await htmlRes.text();
    expect(html).toContain('property="og:title"');
    expect(html).toContain('property="og:description"');
    expect(html).toContain(`content="${ORIGIN}/media/og-posters/prf_a_live/og.webp"`);
    expect(html).toContain('name="twitter:image"');
    expect(html).toContain('<link rel="preload" as="image" href="/media/posters/scn_a_live/p1.webp" />');
    expect(html).not.toContain('<script>alert(1)</script>');

    const meAAfterHtml = (await (
      await SELF.fetch(`${ORIGIN}/api/v1/stage-profiles/me`, { headers: { cookie: userA.cookie } })
    ).json()) as { profileViews: number };
    expect(meAAfterHtml.profileViews).toBe(2);

    const html404 = await SELF.fetch(`${ORIGIN}/stages/non-existent-handle`);
    expect(html404.status).toBe(404);
    expect(await html404.text()).toContain('Stage Not Available — VibeStage');

    const headRes = await SELF.fetch(`${ORIGIN}/stages/minh-design`, { method: 'HEAD' });
    expect(headRes.status).toBe(200);
    expect(await headRes.text()).toBe('');
    expect(headRes.headers.get('content-security-policy')).toBeTruthy();

    const extraSeg = await SELF.fetch(`${ORIGIN}/stages/minh-design/extra`);
    expect(extraSeg.status).toBe(404);
    expect(extraSeg.headers.get('content-security-policy')).toBeTruthy();
    expect(extraSeg.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    expect(await extraSeg.text()).toContain('Stage Not Available — VibeStage');

    const methodNotAllowed = await SELF.fetch(`${ORIGIN}/stages/minh-design`, { method: 'POST' });
    expect(methodNotAllowed.status).toBe(405);
    expect(methodNotAllowed.headers.get('allow')).toBe('GET, HEAD');
  });

  it('BR-004 & BR-006: vẫn phục vụ cảnh mẫu deprecated đã license_verified=1, lọc sạch mẫu draft hoặc chưa duyệt bản quyền', async () => {
    const owner = await seedSession('pub_preset_filter', 'free');
    const basePreset = await env.DB.prepare(
      'SELECT parameter_schema_json, hero_keyframe_json FROM scene_presets WHERE id = ?',
    )
      .bind('preset_3d_tilt')
      .first<{ parameter_schema_json: string; hero_keyframe_json: string }>();
    const addPreset = (id: string, slug: string, status: string, verified: number) =>
      env.DB.prepare(
        `INSERT OR REPLACE INTO scene_presets (id, slug, name_en, name_vi, category, tier, status, license_verified, license_source, schema_version, parameter_schema_json, hero_keyframe_json, created_at)
           VALUES (?, ?, 'P', 'P', 'profile-card', 'free', ?, ?, 'MIT', 1, ?, ?, ?)`,
      )
        .bind(
          id,
          slug,
          status,
          verified,
          basePreset?.parameter_schema_json,
          basePreset?.hero_keyframe_json,
          NOW,
        )
        .run();

    await addPreset('preset_dep_ok', 'dep-ok', 'deprecated', 1);
    await addPreset('preset_draft_bad', 'draft-bad', 'draft', 1);
    await addPreset('preset_unver_bad', 'unver-bad', 'active', 0);

    await insertScene('scn_dep_ok', owner.userId, 'published', undefined, 'preset_dep_ok');
    await insertScene('scn_draft_bad', owner.userId, 'published', undefined, 'preset_draft_bad');
    await insertScene('scn_unver_bad', owner.userId, 'published', undefined, 'preset_unver_bad');

    await insertProfile('prf_preset_chk', owner.userId, 'preset-guard', 'Guard', 'published');
    await insertBlock('blk_p_1', 'prf_preset_chk', 'scn_dep_ok', 0);
    await insertBlock('blk_p_2', 'prf_preset_chk', 'scn_draft_bad', 1);
    await insertBlock('blk_p_3', 'prf_preset_chk', 'scn_unver_bad', 2);

    const res = await SELF.fetch(`${ORIGIN}/api/v1/stage-profiles/public/preset-guard`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { blocks: { sceneId: string }[] };
    expect(body.blocks.map((b) => b.sceneId)).toEqual(['scn_dep_ok']);
  });
});
