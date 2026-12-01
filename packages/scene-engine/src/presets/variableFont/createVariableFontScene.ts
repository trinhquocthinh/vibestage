import * as THREE from 'three';
import type {
  CreateVariableFontSceneOptions,
  SceneContainerLike,
  SceneEngineController,
  VariableFontParams,
  WebGLRendererLike,
} from '../../types/sceneEngineTypes.js';
import { createThreePresetController } from '../shared/createThreePresetController.js';
import {
  buildVariableFontStage,
  VARIABLE_FONT_HERO_POSE,
  type VariableFontStage,
} from './buildVariableFontStage.js';
import { paintVariableFontSurface } from './paintVariableFontSurface.js';
import {
  DEFAULT_VARIABLE_FONT_PARAMS,
  resolveVariableFontParams,
  VARIABLE_FONT_HERO_KEYFRAME,
  VARIABLE_FONT_PARAMETER_GROUPS,
  VARIABLE_FONT_PRESET_ID,
  VARIABLE_FONT_SCHEMA_VERSION,
  VARIABLE_FONT_SLUG,
} from './variableFontPreset.js';

function syncRibbonUniforms(stage: VariableFontStage, params: VariableFontParams): void {
  paintVariableFontSurface(stage.specimenSurface, params);
  stage.specimenTexture.needsUpdate = true;
  const { uniforms } = stage.shaderMaterial;
  if (uniforms.uInkColor?.value instanceof THREE.Color) {
    uniforms.uInkColor.value.set(params.inkColor);
  }
  if (uniforms.uWeightContrast) uniforms.uWeightContrast.value = params.weightContrast;
  if (uniforms.uWaveAmplitude) uniforms.uWaveAmplitude.value = params.waveAmplitude;
}

function drawRibbonPose(
  stage: VariableFontStage,
  renderer: WebGLRendererLike,
  pose: { elapsedSec: number; pitchRad: number; yawRad: number; rollRad: number },
  pointerX: number,
  pointerY: number,
): void {
  const matUniforms = stage.shaderMaterial.uniforms;
  if (matUniforms.uTime) matUniforms.uTime.value = pose.elapsedSec;
  if (matUniforms.uPointer?.value instanceof THREE.Vector2) {
    matUniforms.uPointer.value.x = pointerX;
    matUniforms.uPointer.value.y = pointerY;
  }
  const rot = stage.ribbonGroup.rotation;
  rot.x = pose.pitchRad;
  rot.y = pose.yawRad;
  rot.z = pose.rollRad;
  renderer.render(stage.scene, stage.camera);
}

// Khởi tạo bộ điều khiển cảnh Variable Kinetic Font độc lập khỏi React và Hono.
export function createVariableFontScene(
  container: SceneContainerLike,
  options?: CreateVariableFontSceneOptions,
): SceneEngineController<VariableFontParams> {
  return createThreePresetController(container, options, {
    presetId: VARIABLE_FONT_PRESET_ID,
    slug: VARIABLE_FONT_SLUG,
    schemaVersion: VARIABLE_FONT_SCHEMA_VERSION,
    parameterGroups: VARIABLE_FONT_PARAMETER_GROUPS,
    defaultParams: DEFAULT_VARIABLE_FONT_PARAMS,
    heroKeyframe: VARIABLE_FONT_HERO_KEYFRAME,
    resolveParams: resolveVariableFontParams,
    buildStage: buildVariableFontStage,
    applyParams: syncRibbonUniforms,
    renderHeroPose: (stage, renderer) => drawRibbonPose(stage, renderer, VARIABLE_FONT_HERO_POSE, 0, 0),
    renderLiveFrame(stage, renderer, { elapsedSec, pointerCurrent, pointerTarget, params }) {
      pointerCurrent.x += (pointerTarget.x - pointerCurrent.x) * 0.095;
      pointerCurrent.y += (pointerTarget.y - pointerCurrent.y) * 0.095;
      const sway = params.waveAmplitude;
      drawRibbonPose(
        stage,
        renderer,
        {
          elapsedSec,
          pitchRad: VARIABLE_FONT_HERO_POSE.pitchRad - pointerCurrent.y * 0.14 * sway,
          yawRad: VARIABLE_FONT_HERO_POSE.yawRad + pointerCurrent.x * 0.18 * sway,
          rollRad: VARIABLE_FONT_HERO_POSE.rollRad + Math.cos(elapsedSec * 0.7) * 0.015 * sway,
        },
        pointerCurrent.x,
        pointerCurrent.y,
      );
    },
    captureStageState(stage) {
      const pointer = stage.shaderMaterial.uniforms.uPointer?.value;
      return {
        rot: stage.ribbonGroup.rotation.clone(),
        uTime: stage.shaderMaterial.uniforms.uTime?.value as number,
        pointer: pointer instanceof THREE.Vector2 ? pointer.clone() : new THREE.Vector2(0, 0),
      };
    },
    restoreStageState(stage, state) {
      stage.ribbonGroup.rotation.copy(state.rot);
      if (stage.shaderMaterial.uniforms.uTime) stage.shaderMaterial.uniforms.uTime.value = state.uTime;
      if (stage.shaderMaterial.uniforms.uPointer?.value instanceof THREE.Vector2) {
        stage.shaderMaterial.uniforms.uPointer.value.copy(state.pointer);
      }
    },
  });
}
