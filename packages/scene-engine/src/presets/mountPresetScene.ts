import type { ScenePreset } from '@vibestage/contracts';
import type {
  ConwayLifeParams,
  CreateSceneOptions,
  CubeShowcaseParams,
  FlipCardParams,
  GlitchTypeParams,
  PolaroidFilmParams,
  SceneContainerLike,
  SceneEngineController,
  TiltCardParams,
  VariableFontParams,
  Win95CardParams,
} from '../types/sceneEngineTypes.js';
import { CONWAY_LIFE_PRESET_ID, CONWAY_LIFE_SLUG } from './conwayLife/conwayLifePreset.js';
import { createConwayLifeScene } from './conwayLife/createConwayLifeScene.js';
import { createCubeShowcaseScene } from './cubeShowcase/createCubeShowcaseScene.js';
import {
  CUBE_SHOWCASE_PRESET,
  CUBE_SHOWCASE_PRESET_ID,
  CUBE_SHOWCASE_SLUG,
} from './cubeShowcase/cubeShowcasePreset.js';
import { createFlipCardScene } from './flipCard/createFlipCardScene.js';
import { FLIP_CARD_PRESET_ID, FLIP_CARD_SLUG } from './flipCard/flipCardPreset.js';
import { createGlitchTypeScene } from './glitchType/createGlitchTypeScene.js';
import {
  GLITCH_TYPE_PRESET,
  GLITCH_TYPE_PRESET_ID,
  GLITCH_TYPE_SLUG,
} from './glitchType/glitchTypePreset.js';
import { createPolaroidFilmScene } from './polaroidFilm/createPolaroidFilmScene.js';
import {
  POLAROID_FILM_PRESET,
  POLAROID_FILM_PRESET_ID,
  POLAROID_FILM_SLUG,
} from './polaroidFilm/polaroidFilmPreset.js';
import { createTiltCardScene } from './tiltCard/createTiltCardScene.js';
import { TILT_CARD_PRESET, TILT_CARD_PRESET_ID, TILT_CARD_SLUG } from './tiltCard/tiltCardPreset.js';
import { createVariableFontScene } from './variableFont/createVariableFontScene.js';
import { VARIABLE_FONT_PRESET_ID, VARIABLE_FONT_SLUG } from './variableFont/variableFontPreset.js';
import { createWin95CardScene } from './win95Card/createWin95CardScene.js';
import { WIN95_CARD_PRESET, WIN95_CARD_PRESET_ID, WIN95_CARD_SLUG } from './win95Card/win95CardPreset.js';

export type AnyPresetSceneController =
  | SceneEngineController<TiltCardParams>
  | SceneEngineController<GlitchTypeParams>
  | SceneEngineController<PolaroidFilmParams>
  | SceneEngineController<CubeShowcaseParams>
  | SceneEngineController<Win95CardParams>
  | SceneEngineController<VariableFontParams>
  | SceneEngineController<ConwayLifeParams>
  | SceneEngineController<FlipCardParams>;

// Danh sách đủ 5 mẫu cảnh đinh của Epic 2 (4 free + 1 pro, đồng bộ 1:1 với migration D1).
export const EPIC2_SCENE_PRESETS: readonly ScenePreset[] = [
  TILT_CARD_PRESET,
  GLITCH_TYPE_PRESET,
  POLAROID_FILM_PRESET,
  CUBE_SHOWCASE_PRESET,
  WIN95_CARD_PRESET,
];

// Điều phối khởi tạo bộ điều khiển WebGL tương ứng theo presetId hoặc slug; ném RangeError nếu không hợp lệ.
export function mountPresetScene(
  presetIdOrSlug: string,
  container: SceneContainerLike,
  options?: CreateSceneOptions<Record<string, unknown>>,
): AnyPresetSceneController {
  switch (presetIdOrSlug) {
    case TILT_CARD_PRESET_ID:
    case TILT_CARD_SLUG:
      return createTiltCardScene(container, options);
    case GLITCH_TYPE_PRESET_ID:
    case GLITCH_TYPE_SLUG:
      return createGlitchTypeScene(container, options);
    case POLAROID_FILM_PRESET_ID:
    case POLAROID_FILM_SLUG:
      return createPolaroidFilmScene(container, options);
    case CUBE_SHOWCASE_PRESET_ID:
    case CUBE_SHOWCASE_SLUG:
      return createCubeShowcaseScene(container, options);
    case WIN95_CARD_PRESET_ID:
    case WIN95_CARD_SLUG:
      return createWin95CardScene(container, options);
    case VARIABLE_FONT_PRESET_ID:
    case VARIABLE_FONT_SLUG:
      return createVariableFontScene(container, options);
    case CONWAY_LIFE_PRESET_ID:
    case CONWAY_LIFE_SLUG:
      return createConwayLifeScene(container, options);
    case FLIP_CARD_PRESET_ID:
    case FLIP_CARD_SLUG:
      return createFlipCardScene(container, options);
    default:
      throw new RangeError(`Unsupported scene preset identifier: ${presetIdOrSlug}`);
  }
}
