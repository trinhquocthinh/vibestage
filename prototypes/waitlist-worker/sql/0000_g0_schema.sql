-- Khởi tạo 3 bảng phục vụ G0 trên vibestage-prod-db (khớp 100% lược đồ 05-tech-spec §3 & ERD v1.2.0).
-- Dùng CREATE TABLE IF NOT EXISTS để E0 Drizzle migration sau này bảo toàn toàn bộ waitlist_signups.

CREATE TABLE IF NOT EXISTS waitlist_signups (
  email TEXT PRIMARY KEY,
  consented_at TEXT NOT NULL,
  ref TEXT,
  invited_at TEXT
);

CREATE TABLE IF NOT EXISTS rate_limit_buckets (
  bucket_key TEXT NOT NULL,
  window_start_epoch INTEGER NOT NULL,
  hit_count INTEGER NOT NULL,
  PRIMARY KEY (bucket_key, window_start_epoch)
);

CREATE INDEX IF NOT EXISTS idx_ratelimit_window ON rate_limit_buckets (window_start_epoch);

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
  user_id TEXT,
  preset_id TEXT,
  ref TEXT,
  elapsed_ms INTEGER,
  occurred_at TEXT NOT NULL,
  utc_date TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_events_date_name ON product_events (utc_date, name);
CREATE INDEX IF NOT EXISTS idx_events_measurement ON product_events (measurement_id);
