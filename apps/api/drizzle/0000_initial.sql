-- Migration khởi tạo toàn bộ 20 bảng D1 cho VibeStage (05-tech-spec §3 & ERD v1.2.0).
-- Dùng IF NOT EXISTS để chạy an toàn trên vibestage-prod-db đã có dữ liệu Epic G0.

CREATE TABLE IF NOT EXISTS quota_policies (
  plan TEXT PRIMARY KEY,
  max_daily_social_exports INTEGER NOT NULL,
  max_active_stage_blocks INTEGER NOT NULL,
  max_carousel_slides INTEGER NOT NULL,
  max_upload_bytes INTEGER NOT NULL,
  max_daily_exports_per_network INTEGER NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  subscription_plan TEXT NOT NULL REFERENCES quota_policies(plan) CHECK (subscription_plan IN ('free', 'pro')),
  subscription_expires_at TEXT,
  account_status TEXT NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'suspended')),
  signup_source TEXT,
  preferred_locale TEXT NOT NULL DEFAULT 'en' CHECK (preferred_locale IN ('en', 'vi')),
  accepted_terms_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);

CREATE TABLE IF NOT EXISTS oauth_identities (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('github', 'google')),
  provider_subject TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_oauth_user ON oauth_identities (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_oauth_provider_subject ON oauth_identities (provider, provider_subject);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions (expires_at);

CREATE TABLE IF NOT EXISTS scene_presets (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_vi TEXT NOT NULL,
  category TEXT NOT NULL,
  tier TEXT NOT NULL CHECK (tier IN ('free', 'pro')),
  status TEXT NOT NULL CHECK (status IN ('draft', 'active', 'deprecated')),
  license_verified INTEGER NOT NULL DEFAULT 0 CHECK (license_verified IN (0, 1)),
  license_source TEXT NOT NULL,
  schema_version INTEGER NOT NULL DEFAULT 1,
  parameter_schema_json TEXT NOT NULL,
  hero_keyframe_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_presets_status_tier ON scene_presets (status, tier);

CREATE TABLE IF NOT EXISTS media_assets (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  r2_key TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL CHECK (mime_type IN ('image/png', 'image/jpeg', 'image/webp')),
  byte_size INTEGER NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_media_owner ON media_assets (owner_id);

CREATE TABLE IF NOT EXISTS scenes (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  preset_id TEXT NOT NULL REFERENCES scene_presets(id) ON DELETE RESTRICT,
  schema_version INTEGER NOT NULL DEFAULT 1,
  title TEXT NOT NULL,
  parameters_json TEXT NOT NULL,
  corner_signature_mode TEXT NOT NULL DEFAULT 'platform_badge' CHECK (corner_signature_mode IN ('platform_badge', 'custom_handle', 'none')),
  custom_signature_handle TEXT,
  allow_remix INTEGER NOT NULL DEFAULT 1 CHECK (allow_remix IN (0, 1)),
  status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'archived_by_downgrade', 'suspended')),
  remix_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_scenes_owner_status ON scenes (owner_id, status);

CREATE TABLE IF NOT EXISTS scene_posters (
  scene_id TEXT PRIMARY KEY REFERENCES scenes(id) ON DELETE CASCADE,
  r2_key TEXT NOT NULL UNIQUE,
  content_hash TEXT NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scene_remixes (
  id TEXT PRIMARY KEY,
  source_scene_id TEXT REFERENCES scenes(id) ON DELETE SET NULL,
  remixed_scene_id TEXT NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
  remixer_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_remixes_source ON scene_remixes (source_scene_id);
CREATE INDEX IF NOT EXISTS idx_remixes_remixer ON scene_remixes (remixer_user_id);

CREATE TABLE IF NOT EXISTS stage_profiles (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  handle TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL,
  bio TEXT,
  hide_footer_badge INTEGER NOT NULL DEFAULT 0 CHECK (hide_footer_badge IN (0, 1)),
  og_poster_r2_key TEXT,
  status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'suspended')),
  view_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_profiles_handle_status ON stage_profiles (handle, status);

CREATE TABLE IF NOT EXISTS stage_blocks (
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL REFERENCES stage_profiles(id) ON DELETE CASCADE,
  scene_id TEXT NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
  grid_span TEXT NOT NULL CHECK (grid_span IN ('1x1', '2x1', '2x2')),
  order_index INTEGER NOT NULL,
  target_url TEXT,
  status TEXT NOT NULL CHECK (status IN ('published', 'archived_by_downgrade')),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_blocks_profile_order ON stage_blocks (profile_id, order_index);

CREATE TABLE IF NOT EXISTS daily_export_quotas (
  actor_key TEXT NOT NULL,
  utc_date TEXT NOT NULL,
  export_count INTEGER NOT NULL DEFAULT 0,
  last_export_token_hash TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (actor_key, utc_date)
);
CREATE INDEX IF NOT EXISTS idx_quotas_date ON daily_export_quotas (utc_date);

CREATE TABLE IF NOT EXISTS abuse_reports (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL CHECK (target_type IN ('stage_profile', 'scene')),
  target_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  details TEXT,
  reporter_fingerprint_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('open', 'actioned_suspended', 'dismissed')),
  resolution_note TEXT,
  resolved_by_admin_email TEXT,
  created_at TEXT NOT NULL,
  resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_abuse_status_created ON abuse_reports (status, created_at);

CREATE TABLE IF NOT EXISTS rate_limit_buckets (
  bucket_key TEXT NOT NULL,
  window_start_epoch INTEGER NOT NULL,
  hit_count INTEGER NOT NULL,
  PRIMARY KEY (bucket_key, window_start_epoch)
);
CREATE INDEX IF NOT EXISTS idx_ratelimit_window ON rate_limit_buckets (window_start_epoch);

CREATE TABLE IF NOT EXISTS subscription_events (
  external_event_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  processed_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sub_events_user ON subscription_events (user_id);

CREATE TABLE IF NOT EXISTS product_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (
    name IN (
      'preset_opened',
      'param_changed_first',
      'social_export_committed',
      'scene_saved',
      'signup_completed',
      'stage_published',
      'remix_clicked',
      'remix_completed',
      'pro_intent_clicked',
      'badge_clicked'
    )
  ),
  measurement_id TEXT NOT NULL,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  preset_id TEXT,
  ref TEXT,
  elapsed_ms INTEGER,
  occurred_at TEXT NOT NULL,
  utc_date TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_date_name ON product_events (utc_date, name);
CREATE INDEX IF NOT EXISTS idx_events_measurement ON product_events (measurement_id);

CREATE TABLE IF NOT EXISTS waitlist_signups (
  email TEXT PRIMARY KEY,
  consented_at TEXT NOT NULL,
  ref TEXT,
  invited_at TEXT
);

CREATE TABLE IF NOT EXISTS blocked_identities (
  provider TEXT NOT NULL,
  provider_subject_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  blocked_at TEXT NOT NULL,
  PRIMARY KEY (provider, provider_subject_hash)
);

CREATE TABLE IF NOT EXISTS revoked_handles (
  handle TEXT PRIMARY KEY COLLATE NOCASE,
  previous_profile_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  revoked_by_admin_email TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_audit_log (
  id TEXT PRIMARY KEY,
  admin_email TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON admin_audit_log (created_at);
