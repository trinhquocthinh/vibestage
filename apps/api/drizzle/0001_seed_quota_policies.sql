-- Nạp cấu hình khởi điểm QuotaPolicy theo BR-013 & BR-056 (idempotent).
INSERT INTO quota_policies (
  plan,
  max_daily_social_exports,
  max_active_stage_blocks,
  max_carousel_slides,
  max_upload_bytes,
  max_daily_exports_per_network,
  updated_at
) VALUES
  ('guest', 3, 0, 10, 0, 30, '2026-11-29T00:00:00.000Z'),
  ('free', 20, 3, 10, 5242880, 30, '2026-11-29T00:00:00.000Z'),
  ('pro', 500, 100, 10, 5242880, 100, '2026-11-29T00:00:00.000Z')
ON CONFLICT(plan) DO NOTHING;
