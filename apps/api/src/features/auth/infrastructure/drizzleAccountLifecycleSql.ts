// Tập câu lệnh SQL chuẩn hóa (100% bind tham số) cho xuất dữ liệu & xóa cứng tài khoản D1 (SPEC-014, BR-044).
export const SELECT_USER_EXPORT_SQL = `SELECT id, email, display_name, avatar_url, subscription_plan,
  subscription_expires_at, account_status, signup_source, preferred_locale,
  accepted_terms_at, created_at, updated_at
  FROM users WHERE id = ?1 LIMIT 1`;

export const SELECT_OAUTH_EXPORT_SQL = `SELECT provider, created_at
  FROM oauth_identities WHERE user_id = ?1 ORDER BY created_at ASC`;

export const SELECT_STAGE_PROFILE_EXPORT_SQL = `SELECT id, handle, display_name, bio, status,
  view_count, hide_footer_badge, og_poster_r2_key, created_at, updated_at
  FROM stage_profiles WHERE owner_id = ?1 LIMIT 1`;

export const SELECT_STAGE_BLOCKS_EXPORT_SQL = `SELECT id, scene_id, grid_span, order_index,
  target_url, status, created_at
  FROM stage_blocks WHERE profile_id = ?1 ORDER BY order_index ASC`;

export const SELECT_SCENES_EXPORT_SQL = `SELECT s.id, s.preset_id, s.schema_version, s.title,
  s.parameters_json, s.corner_signature_mode, s.custom_signature_handle, s.allow_remix,
  s.status, s.remix_count, p.r2_key AS poster_r2_key, s.created_at, s.updated_at
  FROM scenes s
  LEFT JOIN scene_posters p ON p.scene_id = s.id
  WHERE s.owner_id = ?1
  ORDER BY s.created_at ASC`;

export const SELECT_MEDIA_ASSETS_EXPORT_SQL = `SELECT id, r2_key, mime_type, byte_size, width, height, created_at
  FROM media_assets WHERE owner_id = ?1 ORDER BY created_at ASC`;

export const SELECT_REMIXES_EXPORT_SQL = `SELECT id, source_scene_id, remixed_scene_id, created_at
  FROM scene_remixes WHERE remixer_user_id = ?1 ORDER BY created_at ASC`;

export const SELECT_OWNED_SCENE_POSTER_KEYS_SQL = `SELECT p.r2_key
  FROM scene_posters p
  INNER JOIN scenes s ON s.id = p.scene_id
  WHERE s.owner_id = ?1`;

export const HARD_DELETE_STATEMENTS = {
  nullifyRemixSources:
    'UPDATE scene_remixes SET source_scene_id = NULL WHERE source_scene_id IN (SELECT id FROM scenes WHERE owner_id = ?1)',
  nullifyProductEvents: 'UPDATE product_events SET user_id = NULL WHERE user_id = ?1',
  deleteStageBlocks: `DELETE FROM stage_blocks
    WHERE profile_id IN (SELECT id FROM stage_profiles WHERE owner_id = ?1)
       OR scene_id IN (SELECT id FROM scenes WHERE owner_id = ?1)`,
  deleteScenePosters:
    'DELETE FROM scene_posters WHERE scene_id IN (SELECT id FROM scenes WHERE owner_id = ?1)',
  deleteOwnedRemixes: `DELETE FROM scene_remixes
    WHERE remixer_user_id = ?1
       OR remixed_scene_id IN (SELECT id FROM scenes WHERE owner_id = ?1)`,
  deleteScenes: 'DELETE FROM scenes WHERE owner_id = ?1',
  deleteStageProfiles: 'DELETE FROM stage_profiles WHERE owner_id = ?1',
  deleteMediaAssets: 'DELETE FROM media_assets WHERE owner_id = ?1',
  deleteSessions: 'DELETE FROM sessions WHERE user_id = ?1',
  deleteOAuthIdentities: 'DELETE FROM oauth_identities WHERE user_id = ?1',
  deleteSubscriptionEvents: 'DELETE FROM subscription_events WHERE user_id = ?1',
  deleteDailyQuotas: 'DELETE FROM daily_export_quotas WHERE actor_key = ?1',
  deleteWaitlistSignup:
    'DELETE FROM waitlist_signups WHERE LOWER(email) = LOWER((SELECT email FROM users WHERE id = ?1))',
  deleteUser: 'DELETE FROM users WHERE id = ?1',
} as const;
