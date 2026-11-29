-- Seed dữ liệu mẫu cục bộ (lặp lại chính sách hạn mức khởi điểm và mẫu cảnh chuẩn 3D Tilt Card).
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

INSERT INTO scene_presets (
  id,
  slug,
  name_en,
  name_vi,
  category,
  tier,
  status,
  license_verified,
  license_source,
  schema_version,
  parameter_schema_json,
  hero_keyframe_json,
  created_at
) VALUES (
  'preset_3d_tilt',
  '3d-tilt-card',
  '3D Glass Tilt Card',
  'Thẻ kính nghiêng 3D',
  'profile-card',
  'free',
  'active',
  1,
  'MIT — VibeStage Original',
  1,
  '[{"key":"copy","label":"Copy","parameters":[{"type":"string","key":"headline","label":"Card Headline","defaultValue":"Design Engineer & Creative Builder","maxLength":56},{"type":"string","key":"roleTag","label":"Status Badge","defaultValue":"AVAILABLE FOR Q4 PROJECTS","maxLength":32}]},{"key":"palette","label":"Palette","parameters":[{"type":"color","key":"accentColor","label":"Accent Light","defaultValue":"#FF5500"}]},{"key":"lighting","label":"Lighting","parameters":[{"type":"number","key":"lightIntensity","label":"Glass Specular","defaultValue":0.95,"min":0.2,"max":1.4,"step":0.05}]},{"key":"motion","label":"Motion","parameters":[{"type":"number","key":"tiltDepth","label":"3D Tilt Depth","defaultValue":0.75,"min":0,"max":1,"step":0.05}]}]',
  '{"cameraPosition":[0,0,5.4],"cameraTarget":[0,0,0],"fovDeg":36,"presetPose":{"elapsedSec":1.65,"pitchRad":-0.14,"yawRad":0.22,"rollRad":-0.04}}',
  '2026-11-29T00:00:00.000Z'
)
ON CONFLICT(id) DO UPDATE SET
  slug = excluded.slug,
  name_en = excluded.name_en,
  name_vi = excluded.name_vi,
  category = excluded.category,
  tier = excluded.tier,
  status = excluded.status,
  license_verified = excluded.license_verified,
  license_source = excluded.license_source,
  schema_version = excluded.schema_version,
  parameter_schema_json = excluded.parameter_schema_json,
  hero_keyframe_json = excluded.hero_keyframe_json;
