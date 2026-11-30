-- Seed dữ liệu mẫu cục bộ (chính sách hạn mức khởi điểm và đủ 5 mẫu cảnh chuẩn Epic 2).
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
) VALUES
  (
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
  ),
  (
    'preset_glitch_type',
    'glitch-kinetic-type',
    'Glitch Kinetic Type',
    'Chữ chuyển động Glitch',
    'kinetic-type',
    'free',
    'active',
    1,
    'MIT — VibeStage Original',
    1,
    '[{"key":"typography","label":"Typography","parameters":[{"type":"string","key":"statement","label":"Kinetic Headline","defaultValue":"SHIP VISUALS NOT SLOP","maxLength":42},{"type":"string","key":"monoTag","label":"Mono Sub-label","defaultValue":"KINETIC // 60FPS WEBGL","maxLength":32}]},{"key":"palette","label":"Palette","parameters":[{"type":"color","key":"accentColor","label":"Signal Color","defaultValue":"#FF5500"}]},{"key":"glitch","label":"Glitch","parameters":[{"type":"number","key":"glitchIntensity","label":"Slice & Chroma","defaultValue":0.55,"min":0,"max":1,"step":0.05}]},{"key":"motion","label":"Motion","parameters":[{"type":"number","key":"waveSpeed","label":"Pulse Cadence","defaultValue":1,"min":0.2,"max":2,"step":0.1}]}]',
    '{"cameraPosition":[0,0,5.35],"cameraTarget":[0,0,0],"fovDeg":36,"presetPose":{"elapsedSec":1.35,"pitchRad":0.04,"yawRad":-0.07,"rollRad":0}}',
    '2026-11-29T00:00:00.000Z'
  ),
  (
    'preset_polaroid_film',
    'polaroid-retro-film',
    'Polaroid Retro Film',
    'Khung ảnh phim Polaroid',
    'retro-photo',
    'free',
    'active',
    1,
    'MIT — VibeStage Original',
    1,
    '[{"key":"story","label":"Story","parameters":[{"type":"string","key":"caption","label":"Frame Caption","defaultValue":"Late night studio build · Tokyo","maxLength":44},{"type":"string","key":"dateStamp","label":"Date Stamp","defaultValue":"NOV 29 · 2026","maxLength":20}]},{"key":"film","label":"Film","parameters":[{"type":"color","key":"filmTint","label":"Emulsion Tone","defaultValue":"#FF5500"},{"type":"number","key":"grainAndWarmth","label":"Grain & Warmth","defaultValue":0.65,"min":0,"max":1,"step":0.05}]},{"key":"motion","label":"Motion","parameters":[{"type":"number","key":"floatTilt","label":"Paper Float Tilt","defaultValue":0.7,"min":0,"max":1,"step":0.05}]}]',
    '{"cameraPosition":[0,0,5.4],"cameraTarget":[0,0,0],"fovDeg":36,"presetPose":{"elapsedSec":1.2,"pitchRad":-0.07,"yawRad":0.17,"rollRad":-0.078}}',
    '2026-11-29T00:00:00.000Z'
  ),
  (
    'preset_cube_showcase',
    '3d-cube-showcase',
    'Interactive 3D Cube Showcase',
    'Khối lập phương 3D tương tác',
    '3d-showcase',
    'pro',
    'active',
    1,
    'MIT — VibeStage Original',
    1,
    '[{"key":"faces","label":"Cube Faces","parameters":[{"type":"string","key":"primaryTitle","label":"Front Title","defaultValue":"LAUNCH V2.4 // ZERO LATENCY","maxLength":40},{"type":"string","key":"secondaryMetric","label":"Side Metric","defaultValue":"99.98% EDGE UPTIME","maxLength":32},{"type":"string","key":"topBadge","label":"Top Badge","defaultValue":"BUILD 04 · PRODUCTION","maxLength":28}]},{"key":"palette","label":"Palette","parameters":[{"type":"color","key":"accentColor","label":"Rim Accent","defaultValue":"#FF5500"}]},{"key":"lighting","label":"Surface & Rim","parameters":[{"type":"number","key":"rimGlow","label":"Rim Glow","defaultValue":0.8,"min":0.1,"max":1.5,"step":0.05}]},{"key":"motion","label":"Rotation","parameters":[{"type":"number","key":"spinSpeed","label":"Spin Speed","defaultValue":0.75,"min":0,"max":2,"step":0.05}]}]',
    '{"cameraPosition":[0,0.15,6.5],"cameraTarget":[0,0,0],"fovDeg":36,"presetPose":{"elapsedSec":1.5,"pitchRad":0.38,"yawRad":-0.58,"rollRad":0.03}}',
    '2026-11-29T00:00:00.000Z'
  ),
  (
    'preset_win95_card',
    'win95-nostalgia-card',
    'Win95 Nostalgia Card',
    'Thẻ hộp thoại Win95 hoài cổ',
    'retro-ui',
    'free',
    'active',
    1,
    'MIT — VibeStage Original',
    1,
    '[{"key":"window","label":"Window Copy","parameters":[{"type":"string","key":"windowTitle","label":"Window Title","defaultValue":"VIBESTAGE_95.EXE","maxLength":32},{"type":"string","key":"dialogMessage","label":"Dialog Message","defaultValue":"System ready. Ship bold creative work on the open web.","maxLength":64},{"type":"string","key":"ctaLabel","label":"CTA Label","defaultValue":"OK // LAUNCH","maxLength":18}]},{"key":"palette","label":"Title Bar","parameters":[{"type":"color","key":"titleBarColor","label":"Title Bar Color","defaultValue":"#000080"}]},{"key":"crt","label":"CRT Finish","parameters":[{"type":"number","key":"crtScanline","label":"CRT Scanline","defaultValue":0.45,"min":0,"max":1,"step":0.05}]},{"key":"motion","label":"Window Float","parameters":[{"type":"number","key":"floatDepth","label":"Float Depth","defaultValue":0.7,"min":0,"max":1,"step":0.05}]}]',
    '{"cameraPosition":[0,0,5.8],"cameraTarget":[0,0,0],"fovDeg":36,"presetPose":{"elapsedSec":1.4,"pitchRad":-0.08,"yawRad":0.16,"rollRad":-0.02}}',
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
