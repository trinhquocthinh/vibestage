import {
  HeroKeyframeSchema,
  ScenePresetSchema,
  validatePresetMigrationChain,
  type ScenePreset,
} from '@vibestage/contracts';
import { CONWAY_LIFE_PRESET } from './conwayLife/conwayLifePreset.js';
import { CUBE_SHOWCASE_PRESET } from './cubeShowcase/cubeShowcasePreset.js';
import { FLIP_CARD_PRESET } from './flipCard/flipCardPreset.js';
import { GLITCH_TYPE_PRESET } from './glitchType/glitchTypePreset.js';
import { SCENE_ENGINE_PRESET_MIGRATIONS } from './migrations/presetMigrations.js';
import { POLAROID_FILM_PRESET } from './polaroidFilm/polaroidFilmPreset.js';
import { TILT_CARD_PRESET } from './tiltCard/tiltCardPreset.js';
import { VARIABLE_FONT_PRESET } from './variableFont/variableFontPreset.js';
import { WIN95_CARD_PRESET } from './win95Card/win95CardPreset.js';

export const OPEN_LICENSE_PREFIXES = [
  'MIT',
  'Apache-2.0',
  'BSD-3-Clause',
  'ISC',
  'CC0',
  'SIL OFL 1.1',
] as const;

// Danh mục đầy đủ 8 mẫu cảnh Đợt 1 của VibeStage (5 free + 3 pro, F-01 & BR-004).
export const BATCH1_SCENE_PRESETS: readonly ScenePreset[] = [
  TILT_CARD_PRESET,
  GLITCH_TYPE_PRESET,
  POLAROID_FILM_PRESET,
  CUBE_SHOWCASE_PRESET,
  WIN95_CARD_PRESET,
  VARIABLE_FONT_PRESET,
  CONWAY_LIFE_PRESET,
  FLIP_CARD_PRESET,
];

export interface Batch1PresetAuditReport {
  readonly ok: boolean;
  readonly total: number;
  readonly freeCount: number;
  readonly proCount: number;
  readonly issues: readonly string[];
}

// Kiểm tra chuỗi license_source thuộc danh sách giấy phép mở thương mại hợp lệ (BR-004).
export function isApprovedCommercialLicenseSource(licenseSource: string): boolean {
  const normalized = licenseSource.trim();
  if (normalized.length === 0) return false;
  return OPEN_LICENSE_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}

// Chỉ giữ lại các mẫu đang active, đã xác thực bản quyền và dùng giấy phép mở hợp lệ (TC-002, BR-004).
export function filterVerifiedActivePresets<T extends ScenePreset>(presets: readonly T[]): T[] {
  return presets.filter(
    (preset) =>
      preset.status === 'active' &&
      preset.licenseVerified &&
      isApprovedCommercialLicenseSource(preset.licenseSource),
  );
}

// Kiểm định toàn diện đủ 8 mẫu Đợt 1 về phân bổ tier, bản quyền, HeroKeyframe & chuỗi migration (TC-001, TC-045, TC-071).
export function auditBatch1PresetCatalog(presets: readonly ScenePreset[]): Batch1PresetAuditReport {
  const issues: string[] = [];
  if (presets.length !== 8) {
    issues.push(`Kỳ vọng đủ 8 mẫu Đợt 1 nhưng nhận ${presets.length}.`);
  }
  const seenIds = new Set<string>();
  const seenSlugs = new Set<string>();
  let freeCount = 0;
  let proCount = 0;

  for (const preset of presets) {
    if (seenIds.has(preset.id)) issues.push(`Trùng presetId: ${preset.id}`);
    seenIds.add(preset.id);
    if (seenSlugs.has(preset.slug)) issues.push(`Trùng slug: ${preset.slug}`);
    seenSlugs.add(preset.slug);

    if (preset.tier === 'free') freeCount += 1;
    else proCount += 1;

    if (!ScenePresetSchema.safeParse(preset).success) {
      issues.push(`${preset.id}: vi phạm ScenePresetSchema.`);
    }
    if (!HeroKeyframeSchema.safeParse(preset.heroKeyframe).success) {
      issues.push(`${preset.id}: thiếu hoặc sai HeroKeyframe (BR-005).`);
    }
    if (!preset.licenseVerified || !isApprovedCommercialLicenseSource(preset.licenseSource)) {
      issues.push(`${preset.id}: chưa xác thực bản quyền mở hợp lệ (BR-004).`);
    }
    const manifest = SCENE_ENGINE_PRESET_MIGRATIONS[preset.id];
    const chain = validatePresetMigrationChain({
      presetId: preset.id,
      targetVersion: preset.schemaVersion,
      steps: manifest?.steps ?? [],
    });
    if (!chain.ok) {
      issues.push(`${preset.id}: ${chain.message}`);
    }
  }

  return { ok: issues.length === 0, total: presets.length, freeCount, proCount, issues };
}
