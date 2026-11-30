import * as THREE from 'three';
import type {
  CreatePolaroidFilmSceneOptions,
  PolaroidFilmParams,
  SceneContainerLike,
  SceneEngineController,
  WebGLRendererLike,
} from '../../types/sceneEngineTypes.js';
import { createThreePresetController } from '../shared/createThreePresetController.js';
import {
  buildPolaroidFilmStage,
  POLAROID_FILM_HERO_POSE,
  type PolaroidFilmStage,
} from './buildPolaroidFilmStage.js';
import { paintPolaroidPaperMargin, paintPolaroidPhotoArtwork } from './paintPolaroidFilmSurface.js';
import {
  DEFAULT_POLAROID_FILM_PARAMS,
  POLAROID_FILM_HERO_KEYFRAME,
  POLAROID_FILM_PARAMETER_GROUPS,
  POLAROID_FILM_PRESET_ID,
  POLAROID_FILM_SCHEMA_VERSION,
  POLAROID_FILM_SLUG,
  resolvePolaroidFilmParams,
} from './polaroidFilmPreset.js';

function applyStageParams(stage: PolaroidFilmStage, params: PolaroidFilmParams): void {
  paintPolaroidPhotoArtwork(stage.photoSurface, params);
  paintPolaroidPaperMargin(stage.marginSurface, params);
  stage.photoTexture.needsUpdate = true;
  stage.marginTexture.needsUpdate = true;
  const { uniforms } = stage.photoMaterial;
  if (uniforms.uToneTint) uniforms.uToneTint.value = new THREE.Color(params.filmTint);
  if (uniforms.uGrainAndWarmth) uniforms.uGrainAndWarmth.value = params.grainAndWarmth;
}

function renderStagePose(
  stage: PolaroidFilmStage,
  renderer: WebGLRendererLike,
  pose: { elapsedSec: number; pitchRad: number; yawRad: number; rollRad: number },
): void {
  if (stage.photoMaterial.uniforms.uTime) stage.photoMaterial.uniforms.uTime.value = pose.elapsedSec;
  stage.polaroidGroup.rotation.set(pose.pitchRad, pose.yawRad, pose.rollRad);
  renderer.render(stage.scene, stage.camera);
}

// Khởi tạo bộ điều khiển cảnh Polaroid Retro Film độc lập khỏi React và Hono.
export function createPolaroidFilmScene(
  container: SceneContainerLike,
  options?: CreatePolaroidFilmSceneOptions,
): SceneEngineController<PolaroidFilmParams> {
  return createThreePresetController(container, options, {
    presetId: POLAROID_FILM_PRESET_ID,
    slug: POLAROID_FILM_SLUG,
    schemaVersion: POLAROID_FILM_SCHEMA_VERSION,
    parameterGroups: POLAROID_FILM_PARAMETER_GROUPS,
    defaultParams: DEFAULT_POLAROID_FILM_PARAMS,
    heroKeyframe: POLAROID_FILM_HERO_KEYFRAME,
    resolveParams: resolvePolaroidFilmParams,
    buildStage: buildPolaroidFilmStage,
    applyParams: applyStageParams,
    renderHeroPose: (stage, renderer) => renderStagePose(stage, renderer, POLAROID_FILM_HERO_POSE),
    renderLiveFrame(stage, renderer, { elapsedSec, pointerCurrent, pointerTarget, params }) {
      pointerCurrent.x += (pointerTarget.x - pointerCurrent.x) * 0.08;
      pointerCurrent.y += (pointerTarget.y - pointerCurrent.y) * 0.08;
      const tilt = params.floatTilt;
      renderStagePose(stage, renderer, {
        elapsedSec,
        pitchRad: -0.05 - pointerCurrent.y * 0.22 * tilt,
        yawRad: 0.08 + pointerCurrent.x * 0.28 * tilt,
        rollRad: POLAROID_FILM_HERO_POSE.rollRad + Math.sin(elapsedSec * 0.8) * 0.03 * tilt,
      });
    },
    captureStageState: (stage) => ({
      rot: stage.polaroidGroup.rotation.clone(),
      uTime: stage.photoMaterial.uniforms.uTime?.value as number,
    }),
    restoreStageState(stage, state) {
      stage.polaroidGroup.rotation.copy(state.rot);
      if (stage.photoMaterial.uniforms.uTime) stage.photoMaterial.uniforms.uTime.value = state.uTime;
    },
  });
}
