import * as THREE from 'three';
import type {
  CreateTiltCardSceneOptions,
  SceneContainerLike,
  SceneEngineController,
  TiltCardParams,
  WebGLRendererLike,
} from '../../types/sceneEngineTypes.js';
import { createThreePresetController } from '../shared/createThreePresetController.js';
import { buildTiltCardStage, TILT_CARD_HERO_POSE, type TiltCardStage } from './buildTiltCardStage.js';
import { paintTiltCardSurface } from './paintTiltCardSurface.js';
import {
  DEFAULT_TILT_CARD_PARAMS,
  resolveTiltCardParams,
  TILT_CARD_HERO_KEYFRAME,
  TILT_CARD_PARAMETER_GROUPS,
  TILT_CARD_PRESET_ID,
  TILT_CARD_SCHEMA_VERSION,
  TILT_CARD_SLUG,
} from './tiltCardPreset.js';

function applyStageParams(stage: TiltCardStage, params: TiltCardParams): void {
  paintTiltCardSurface(stage.cardSurface, params);
  stage.cardTexture.needsUpdate = true;
  const { uniforms } = stage.frontMaterial;
  if (uniforms.uAccentColor) uniforms.uAccentColor.value = new THREE.Color(params.accentColor);
  if (uniforms.uLightIntensity) uniforms.uLightIntensity.value = params.lightIntensity;
  stage.accentLight.color.set(params.accentColor);
  stage.backRing.material.color.set(params.accentColor);
}

function renderStagePose(
  stage: TiltCardStage,
  renderer: WebGLRendererLike,
  pose: { elapsedSec: number; pitchRad: number; yawRad: number; rollRad: number },
): void {
  if (stage.frontMaterial.uniforms.uTime) stage.frontMaterial.uniforms.uTime.value = pose.elapsedSec;
  stage.cardGroup.rotation.set(pose.pitchRad, pose.yawRad, pose.rollRad);
  stage.backRing.rotation.z = pose.elapsedSec * 0.12;
  renderer.render(stage.scene, stage.camera);
}

// Khởi tạo bộ điều khiển cảnh 3D Glass Tilt Card độc lập hoàn toàn khỏi React và Hono.
export function createTiltCardScene(
  container: SceneContainerLike,
  options?: CreateTiltCardSceneOptions,
): SceneEngineController<TiltCardParams> {
  return createThreePresetController(container, options, {
    presetId: TILT_CARD_PRESET_ID,
    slug: TILT_CARD_SLUG,
    schemaVersion: TILT_CARD_SCHEMA_VERSION,
    parameterGroups: TILT_CARD_PARAMETER_GROUPS,
    defaultParams: DEFAULT_TILT_CARD_PARAMS,
    heroKeyframe: TILT_CARD_HERO_KEYFRAME,
    resolveParams: resolveTiltCardParams,
    buildStage: buildTiltCardStage,
    applyParams: applyStageParams,
    renderHeroPose: (stage, renderer) => renderStagePose(stage, renderer, TILT_CARD_HERO_POSE),
    renderLiveFrame(stage, renderer, { elapsedSec, pointerCurrent, pointerTarget, params }) {
      pointerCurrent.x += (pointerTarget.x - pointerCurrent.x) * 0.08;
      pointerCurrent.y += (pointerTarget.y - pointerCurrent.y) * 0.08;
      const depth = params.tiltDepth;
      renderStagePose(stage, renderer, {
        elapsedSec,
        pitchRad: Math.cos(elapsedSec * 0.7) * 0.06 * depth - pointerCurrent.y * 0.28 * depth,
        yawRad: Math.sin(elapsedSec * 0.9) * 0.11 * depth + pointerCurrent.x * 0.34 * depth,
        rollRad: -pointerCurrent.x * 0.04 * depth,
      });
    },
    captureStageState: (stage) => ({
      rot: stage.cardGroup.rotation.clone(),
      ringZ: stage.backRing.rotation.z,
      uTime: stage.frontMaterial.uniforms.uTime?.value as number,
    }),
    restoreStageState(stage, state) {
      stage.cardGroup.rotation.copy(state.rot);
      stage.backRing.rotation.z = state.ringZ;
      if (stage.frontMaterial.uniforms.uTime) stage.frontMaterial.uniforms.uTime.value = state.uTime;
    },
  });
}
