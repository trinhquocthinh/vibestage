import type {
  CreateWin95CardSceneOptions,
  SceneContainerLike,
  SceneEngineController,
  WebGLRendererLike,
  Win95CardParams,
} from '../../types/sceneEngineTypes.js';
import { createThreePresetController } from '../shared/createThreePresetController.js';
import { buildWin95CardStage, WIN95_CARD_HERO_POSE, type Win95CardStage } from './buildWin95CardStage.js';
import { paintWin95CardSurface } from './paintWin95CardSurface.js';
import {
  DEFAULT_WIN95_CARD_PARAMS,
  resolveWin95CardParams,
  WIN95_CARD_HERO_KEYFRAME,
  WIN95_CARD_PARAMETER_GROUPS,
  WIN95_CARD_PRESET_ID,
  WIN95_CARD_SCHEMA_VERSION,
  WIN95_CARD_SLUG,
} from './win95CardPreset.js';

function applyStageParams(stage: Win95CardStage, params: Win95CardParams): void {
  paintWin95CardSurface(stage.windowSurface, params);
  stage.windowTexture.needsUpdate = true;
  if (stage.frontMaterial.uniforms.uCrtScanline) {
    stage.frontMaterial.uniforms.uCrtScanline.value = params.crtScanline;
  }
}

function renderStagePose(
  stage: Win95CardStage,
  renderer: WebGLRendererLike,
  pose: { elapsedSec: number; pitchRad: number; yawRad: number; rollRad: number },
): void {
  if (stage.frontMaterial.uniforms.uTime) {
    stage.frontMaterial.uniforms.uTime.value = pose.elapsedSec;
  }
  stage.windowGroup.rotation.set(pose.pitchRad, pose.yawRad, pose.rollRad);
  renderer.render(stage.scene, stage.camera);
}

// Khởi tạo bộ điều khiển cảnh Win95 Nostalgia Card độc lập khỏi React và Hono.
export function createWin95CardScene(
  container: SceneContainerLike,
  options?: CreateWin95CardSceneOptions,
): SceneEngineController<Win95CardParams> {
  return createThreePresetController(container, options, {
    presetId: WIN95_CARD_PRESET_ID,
    slug: WIN95_CARD_SLUG,
    schemaVersion: WIN95_CARD_SCHEMA_VERSION,
    parameterGroups: WIN95_CARD_PARAMETER_GROUPS,
    defaultParams: DEFAULT_WIN95_CARD_PARAMS,
    heroKeyframe: WIN95_CARD_HERO_KEYFRAME,
    resolveParams: resolveWin95CardParams,
    buildStage: buildWin95CardStage,
    applyParams: applyStageParams,
    renderHeroPose: (stage, renderer) => renderStagePose(stage, renderer, WIN95_CARD_HERO_POSE),
    renderLiveFrame(stage, renderer, { elapsedSec, pointerCurrent, pointerTarget, params }) {
      pointerCurrent.x += (pointerTarget.x - pointerCurrent.x) * 0.085;
      pointerCurrent.y += (pointerTarget.y - pointerCurrent.y) * 0.085;
      const depth = params.floatDepth;
      renderStagePose(stage, renderer, {
        elapsedSec,
        pitchRad: WIN95_CARD_HERO_POSE.pitchRad - pointerCurrent.y * 0.2 * depth,
        yawRad: WIN95_CARD_HERO_POSE.yawRad + pointerCurrent.x * 0.24 * depth,
        rollRad: WIN95_CARD_HERO_POSE.rollRad + Math.sin(elapsedSec * 0.85) * 0.025 * depth,
      });
    },
    captureStageState: (stage) => ({
      rot: stage.windowGroup.rotation.clone(),
      uTime: stage.frontMaterial.uniforms.uTime?.value as number,
    }),
    restoreStageState(stage, state) {
      stage.windowGroup.rotation.copy(state.rot);
      if (stage.frontMaterial.uniforms.uTime) {
        stage.frontMaterial.uniforms.uTime.value = state.uTime;
      }
    },
  });
}
