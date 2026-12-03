import type {
  AccountExportSnapshot,
  AccountLifecycleRepositoryPort,
} from '../application/ports/accountLifecyclePort.js';
import type { OwnedR2KeySources } from '../domain/accountDeletionPolicy.js';
import {
  HARD_DELETE_STATEMENTS,
  SELECT_MEDIA_ASSETS_EXPORT_SQL,
  SELECT_OAUTH_EXPORT_SQL,
  SELECT_OWNED_SCENE_POSTER_KEYS_SQL,
  SELECT_REMIXES_EXPORT_SQL,
  SELECT_SCENES_EXPORT_SQL,
  SELECT_STAGE_BLOCKS_EXPORT_SQL,
  SELECT_STAGE_PROFILE_EXPORT_SQL,
  SELECT_USER_EXPORT_SQL,
} from './drizzleAccountLifecycleSql.js';

interface UserExportRow {
  readonly id: string;
  readonly email: string;
  readonly display_name: string;
  readonly avatar_url: string | null;
  readonly subscription_plan: 'free' | 'pro';
  readonly subscription_expires_at: string | null;
  readonly account_status: 'active' | 'suspended';
  readonly signup_source: string | null;
  readonly preferred_locale: 'en' | 'vi';
  readonly accepted_terms_at: string;
  readonly created_at: string;
  readonly updated_at: string;
}

interface StageProfileExportRow {
  readonly id: string;
  readonly handle: string;
  readonly display_name: string;
  readonly bio: string | null;
  readonly status: string;
  readonly view_count: number;
  readonly hide_footer_badge: number;
  readonly og_poster_r2_key: string | null;
  readonly created_at: string;
  readonly updated_at: string;
}

interface StageBlockExportRow {
  readonly id: string;
  readonly scene_id: string;
  readonly grid_span: string;
  readonly order_index: number;
  readonly target_url: string | null;
  readonly status: string;
  readonly created_at: string;
}

interface SceneExportRow {
  readonly id: string;
  readonly preset_id: string;
  readonly schema_version: number;
  readonly title: string;
  readonly parameters_json: string;
  readonly corner_signature_mode: string;
  readonly custom_signature_handle: string | null;
  readonly allow_remix: number;
  readonly status: string;
  readonly remix_count: number;
  readonly poster_r2_key: string | null;
  readonly created_at: string;
  readonly updated_at: string;
}

interface MediaAssetExportRow {
  readonly id: string;
  readonly r2_key: string;
  readonly mime_type: string;
  readonly byte_size: number;
  readonly width: number;
  readonly height: number;
  readonly created_at: string;
}

interface RemixExportRow {
  readonly id: string;
  readonly source_scene_id: string | null;
  readonly remixed_scene_id: string;
  readonly created_at: string;
}

function mapStageProfileExport(profile: StageProfileExportRow, blocks: readonly StageBlockExportRow[]) {
  return {
    id: profile.id,
    handle: profile.handle,
    displayName: profile.display_name,
    bio: profile.bio,
    status: profile.status,
    viewCount: profile.view_count,
    showFooterBadge: profile.hide_footer_badge === 0,
    ogPosterR2Key: profile.og_poster_r2_key,
    createdAt: profile.created_at,
    updatedAt: profile.updated_at,
    blocks: blocks.map((b) => ({
      id: b.id,
      sceneId: b.scene_id,
      gridSpan: b.grid_span,
      orderIndex: b.order_index,
      targetUrl: b.target_url,
      status: b.status,
      createdAt: b.created_at,
    })),
  };
}

function mapSceneExport(s: SceneExportRow) {
  return {
    id: s.id,
    presetId: s.preset_id,
    schemaVersion: s.schema_version,
    title: s.title,
    parametersJson: s.parameters_json,
    cornerSignatureMode: s.corner_signature_mode,
    customSignatureHandle: s.custom_signature_handle,
    allowRemix: s.allow_remix === 1,
    status: s.status,
    remixCount: s.remix_count,
    posterR2Key: s.poster_r2_key,
    createdAt: s.created_at,
    updatedAt: s.updated_at,
  };
}

async function queryExportSnapshot(db: D1Database, userId: string): Promise<AccountExportSnapshot | null> {
  const user = await db.prepare(SELECT_USER_EXPORT_SQL).bind(userId).first<UserExportRow>();
  if (!user) return null;

  const [oauthRes, profileRow, scenesRes, mediaRes, remixRes] = await Promise.all([
    db.prepare(SELECT_OAUTH_EXPORT_SQL).bind(userId).all<{ provider: string; created_at: string }>(),
    db.prepare(SELECT_STAGE_PROFILE_EXPORT_SQL).bind(userId).first<StageProfileExportRow>(),
    db.prepare(SELECT_SCENES_EXPORT_SQL).bind(userId).all<SceneExportRow>(),
    db.prepare(SELECT_MEDIA_ASSETS_EXPORT_SQL).bind(userId).all<MediaAssetExportRow>(),
    db.prepare(SELECT_REMIXES_EXPORT_SQL).bind(userId).all<RemixExportRow>(),
  ]);

  const blocks = profileRow
    ? (await db.prepare(SELECT_STAGE_BLOCKS_EXPORT_SQL).bind(profileRow.id).all<StageBlockExportRow>())
        .results
    : [];

  return {
    account: {
      id: user.id,
      email: user.email,
      displayName: user.display_name,
      avatarUrl: user.avatar_url,
      subscriptionPlan: user.subscription_plan,
      subscriptionExpiresAt: user.subscription_expires_at,
      accountStatus: user.account_status,
      signupSource: user.signup_source,
      preferredLocale: user.preferred_locale,
      termsAcceptedAt: user.accepted_terms_at,
      createdAt: user.created_at,
      updatedAt: user.updated_at,
    },
    oauthProviders: oauthRes.results.map((r) => ({ provider: r.provider, createdAt: r.created_at })),
    stageProfile: profileRow ? mapStageProfileExport(profileRow, blocks) : null,
    scenes: scenesRes.results.map(mapSceneExport),
    mediaAssets: mediaRes.results.map((m) => ({
      id: m.id,
      r2Key: m.r2_key,
      mimeType: m.mime_type,
      byteSize: m.byte_size,
      width: m.width,
      height: m.height,
      createdAt: m.created_at,
    })),
    remixesCreated: remixRes.results.map((r) => ({
      id: r.id,
      sourceSceneId: r.source_scene_id,
      remixedSceneId: r.remixed_scene_id,
      createdAt: r.created_at,
    })),
  };
}

async function queryOwnedR2Keys(db: D1Database, userId: string): Promise<OwnedR2KeySources | null> {
  const [userRow, profile, posters, assets] = await Promise.all([
    db.prepare('SELECT id FROM users WHERE id = ?1 LIMIT 1').bind(userId).first<{ id: string }>(),
    db
      .prepare('SELECT og_poster_r2_key FROM stage_profiles WHERE owner_id = ?1 LIMIT 1')
      .bind(userId)
      .first<{ og_poster_r2_key: string | null }>(),
    db.prepare(SELECT_OWNED_SCENE_POSTER_KEYS_SQL).bind(userId).all<{ r2_key: string }>(),
    db.prepare('SELECT r2_key FROM media_assets WHERE owner_id = ?1').bind(userId).all<{ r2_key: string }>(),
  ]);
  if (!userRow) return null;
  return {
    stageOgPosterR2Key: profile?.og_poster_r2_key ?? null,
    scenePosterR2Keys: posters.results.map((r) => r.r2_key),
    mediaAssetR2Keys: assets.results.map((r) => r.r2_key),
  };
}

async function executeHardDeleteBatch(
  db: D1Database,
  userId: string,
  quotaActorKey: string,
): Promise<boolean> {
  const s = HARD_DELETE_STATEMENTS;
  const results = await db.batch([
    db.prepare(s.nullifyRemixSources).bind(userId),
    db.prepare(s.nullifyProductEvents).bind(userId),
    db.prepare(s.deleteStageBlocks).bind(userId),
    db.prepare(s.deleteScenePosters).bind(userId),
    db.prepare(s.deleteOwnedRemixes).bind(userId),
    db.prepare(s.deleteScenes).bind(userId),
    db.prepare(s.deleteStageProfiles).bind(userId),
    db.prepare(s.deleteMediaAssets).bind(userId),
    db.prepare(s.deleteSessions).bind(userId),
    db.prepare(s.deleteOAuthIdentities).bind(userId),
    db.prepare(s.deleteSubscriptionEvents).bind(userId),
    db.prepare(s.deleteDailyQuotas).bind(quotaActorKey),
    db.prepare(s.deleteWaitlistSignup).bind(userId),
    db.prepare(s.deleteUser).bind(userId),
  ]);
  return (results.at(-1)?.meta.changes ?? 0) > 0;
}

// Adapter D1 xuất dữ liệu JSON & xóa cứng tài khoản nguyên tử theo thứ tự an toàn không phụ thuộc PRAGMA foreign_keys.
export function createDrizzleAccountLifecycleRepository(db: D1Database): AccountLifecycleRepositoryPort {
  return {
    loadAccountExportSnapshot: (userId) => queryExportSnapshot(db, userId),
    listOwnedR2KeySources: (userId) => queryOwnedR2Keys(db, userId),
    hardDeleteAccountAtomically: (userId, quotaActorKey) => executeHardDeleteBatch(db, userId, quotaActorKey),
  };
}
