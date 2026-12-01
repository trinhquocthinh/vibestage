import {
  ERROR_CODE,
  migrateSceneParameters,
  validatePresetMigrationChain,
  type MigrateSceneParametersResult,
  type PresetParameterMigrationStep,
  type ScenePreset,
} from '@vibestage/contracts';
import {
  CONWAY_LIFE_PRESET_ID,
  CONWAY_LIFE_SCHEMA_VERSION,
  CONWAY_LIFE_SLUG,
} from '../conwayLife/conwayLifePreset.js';
import {
  CUBE_SHOWCASE_PRESET_ID,
  CUBE_SHOWCASE_SCHEMA_VERSION,
  CUBE_SHOWCASE_SLUG,
} from '../cubeShowcase/cubeShowcasePreset.js';
import { FLIP_CARD_PRESET_ID, FLIP_CARD_SCHEMA_VERSION, FLIP_CARD_SLUG } from '../flipCard/flipCardPreset.js';
import {
  GLITCH_TYPE_PRESET_ID,
  GLITCH_TYPE_SCHEMA_VERSION,
  GLITCH_TYPE_SLUG,
} from '../glitchType/glitchTypePreset.js';
import {
  POLAROID_FILM_PRESET_ID,
  POLAROID_FILM_SCHEMA_VERSION,
  POLAROID_FILM_SLUG,
} from '../polaroidFilm/polaroidFilmPreset.js';
import { TILT_CARD_PRESET_ID, TILT_CARD_SCHEMA_VERSION, TILT_CARD_SLUG } from '../tiltCard/tiltCardPreset.js';
import {
  VARIABLE_FONT_PRESET_ID,
  VARIABLE_FONT_SCHEMA_VERSION,
  VARIABLE_FONT_SLUG,
} from '../variableFont/variableFontPreset.js';
import {
  WIN95_CARD_PRESET_ID,
  WIN95_CARD_SCHEMA_VERSION,
  WIN95_CARD_SLUG,
} from '../win95Card/win95CardPreset.js';

export interface PresetMigrationManifest {
  readonly presetId: string;
  readonly presetSlug: string;
  readonly currentVersion: number;
  readonly steps: readonly PresetParameterMigrationStep[];
}

// Danh mục chuỗi nâng cấp lược đồ tham số của mọi ScenePreset trong scene-engine (SPEC-020, BR-049).
export const SCENE_ENGINE_PRESET_MIGRATIONS: Readonly<Record<string, PresetMigrationManifest>> = {
  [TILT_CARD_PRESET_ID]: {
    presetId: TILT_CARD_PRESET_ID,
    presetSlug: TILT_CARD_SLUG,
    currentVersion: TILT_CARD_SCHEMA_VERSION,
    steps: [],
  },
  [GLITCH_TYPE_PRESET_ID]: {
    presetId: GLITCH_TYPE_PRESET_ID,
    presetSlug: GLITCH_TYPE_SLUG,
    currentVersion: GLITCH_TYPE_SCHEMA_VERSION,
    steps: [],
  },
  [POLAROID_FILM_PRESET_ID]: {
    presetId: POLAROID_FILM_PRESET_ID,
    presetSlug: POLAROID_FILM_SLUG,
    currentVersion: POLAROID_FILM_SCHEMA_VERSION,
    steps: [],
  },
  [CUBE_SHOWCASE_PRESET_ID]: {
    presetId: CUBE_SHOWCASE_PRESET_ID,
    presetSlug: CUBE_SHOWCASE_SLUG,
    currentVersion: CUBE_SHOWCASE_SCHEMA_VERSION,
    steps: [],
  },
  [WIN95_CARD_PRESET_ID]: {
    presetId: WIN95_CARD_PRESET_ID,
    presetSlug: WIN95_CARD_SLUG,
    currentVersion: WIN95_CARD_SCHEMA_VERSION,
    steps: [],
  },
  [VARIABLE_FONT_PRESET_ID]: {
    presetId: VARIABLE_FONT_PRESET_ID,
    presetSlug: VARIABLE_FONT_SLUG,
    currentVersion: VARIABLE_FONT_SCHEMA_VERSION,
    steps: [],
  },
  [CONWAY_LIFE_PRESET_ID]: {
    presetId: CONWAY_LIFE_PRESET_ID,
    presetSlug: CONWAY_LIFE_SLUG,
    currentVersion: CONWAY_LIFE_SCHEMA_VERSION,
    steps: [],
  },
  [FLIP_CARD_PRESET_ID]: {
    presetId: FLIP_CARD_PRESET_ID,
    presetSlug: FLIP_CARD_SLUG,
    currentVersion: FLIP_CARD_SCHEMA_VERSION,
    steps: [],
  },
};

// Nâng cấp bộ tham số Scene đã lưu ở phiên bản cũ lên schemaVersion hiện hành của mẫu.
export function upgradePresetSceneParameters(input: {
  readonly preset: Pick<ScenePreset, 'id' | 'schemaVersion' | 'parameterGroups'>;
  readonly fromVersion: number;
  readonly parameters: Record<string, unknown>;
  readonly steps?: readonly PresetParameterMigrationStep[] | undefined;
}): MigrateSceneParametersResult {
  const manifest = Object.hasOwn(SCENE_ENGINE_PRESET_MIGRATIONS, input.preset.id)
    ? SCENE_ENGINE_PRESET_MIGRATIONS[input.preset.id]
    : undefined;
  return migrateSceneParameters({
    presetId: input.preset.id,
    fromVersion: input.fromVersion,
    targetVersion: input.preset.schemaVersion,
    targetParameterGroups: input.preset.parameterGroups,
    parameters: input.parameters,
    steps: input.steps ?? manifest?.steps,
  });
}

// Kiểm tra toàn bộ danh sách mẫu trước khi kích hoạt/phát hành: ném ERR_SCHEMA_MIGRATION_MISSING nếu đứt mắt xích (TC-071).
export function assertPublishablePresetMigrations(
  presets: readonly Pick<ScenePreset, 'id' | 'schemaVersion'>[],
): void {
  for (const preset of presets) {
    const manifest = Object.hasOwn(SCENE_ENGINE_PRESET_MIGRATIONS, preset.id)
      ? SCENE_ENGINE_PRESET_MIGRATIONS[preset.id]
      : undefined;
    const check = validatePresetMigrationChain({
      presetId: preset.id,
      targetVersion: preset.schemaVersion,
      steps: manifest?.steps ?? [],
    });
    if (!check.ok) {
      throw new Error(`${ERROR_CODE.ERR_SCHEMA_MIGRATION_MISSING}: ${check.message}`);
    }
  }
}
