import * as THREE from 'three';
import type {
  CreateGlitchTypeSceneOptions,
  GlitchTypeParams,
  SceneContainerLike,
  SceneEngineController,
  WebGLRendererLike,
} from '../../types/sceneEngineTypes.js';
import { createThreePresetController } from '../shared/createThreePresetController.js';
import { buildGlitchTypeStage, GLITCH_TYPE_HERO_POSE, type GlitchTypeStage } from './buildGlitchTypeStage.js';
import {
  DEFAULT_GLITCH_TYPE_PARAMS,
  GLITCH_TYPE_HERO_KEYFRAME,
  GLITCH_TYPE_PARAMETER_GROUPS,
  GLITCH_TYPE_PRESET_ID,
  GLITCH_TYPE_SCHEMA_VERSION,
  GLITCH_TYPE_SLUG,
  resolveGlitchTypeParams,
} from './glitchTypePreset.js';
import { paintGlitchTypeSurface } from './paintGlitchTypeSurface.js';

function applyStageParams(stage: GlitchTypeStage, params: GlitchTypeParams): void {
  paintGlitchTypeSurface(stage.textSurface, params);
  stage.textTexture.needsUpdate = true;
  const { uniforms } = stage.material;
  if (uniforms.uAccentColor) uniforms.uAccentColor.value = new THREE.Color(params.accentColor);
  if (uniforms.uGlitchIntensity) uniforms.uGlitchIntensity.value = params.glitchIntensity;
  if (uniforms.uWaveSpeed) uniforms.uWaveSpeed.value = params.waveSpeed;
}

function renderStagePose(
  stage: GlitchTypeStage,
  renderer: WebGLRendererLike,
  pose: { elapsedSec: number; pitchRad: number; yawRad: number; rollRad: number },
  pointer: { x: number; y: number },
): void {
  const { uniforms } = stage.material;
  if (uniforms.uTime) uniforms.uTime.value = pose.elapsedSec;
  if (uniforms.uPointer?.value instanceof THREE.Vector2) {
    uniforms.uPointer.value.set(pointer.x, pointer.y);
  }
  stage.plane.rotation.set(pose.pitchRad, pose.yawRad, pose.rollRad);
  renderer.render(stage.scene, stage.camera);
}

// Khởi tạo bộ điều khiển cảnh Glitch Kinetic Type độc lập khỏi React và Hono.
export function createGlitchTypeScene(
  container: SceneContainerLike,
  options?: CreateGlitchTypeSceneOptions,
): SceneEngineController<GlitchTypeParams> {
  return createThreePresetController(container, options, {
    presetId: GLITCH_TYPE_PRESET_ID,
    slug: GLITCH_TYPE_SLUG,
    schemaVersion: GLITCH_TYPE_SCHEMA_VERSION,
    parameterGroups: GLITCH_TYPE_PARAMETER_GROUPS,
    defaultParams: DEFAULT_GLITCH_TYPE_PARAMS,
    heroKeyframe: GLITCH_TYPE_HERO_KEYFRAME,
    resolveParams: resolveGlitchTypeParams,
    buildStage: buildGlitchTypeStage,
    applyParams: applyStageParams,
    renderHeroPose: (stage, renderer) =>
      renderStagePose(stage, renderer, GLITCH_TYPE_HERO_POSE, { x: 0, y: 0 }),
    renderLiveFrame(stage, renderer, { elapsedSec, pointerCurrent, pointerTarget }) {
      pointerCurrent.x += (pointerTarget.x - pointerCurrent.x) * 0.1;
      pointerCurrent.y += (pointerTarget.y - pointerCurrent.y) * 0.1;
      renderStagePose(
        stage,
        renderer,
        { elapsedSec, pitchRad: -pointerCurrent.y * 0.12, yawRad: pointerCurrent.x * 0.15, rollRad: 0 },
        pointerCurrent,
      );
    },
    captureStageState(stage) {
      const pointer = stage.material.uniforms.uPointer?.value;
      return {
        rot: stage.plane.rotation.clone(),
        uTime: stage.material.uniforms.uTime?.value as number,
        pointer: pointer instanceof THREE.Vector2 ? pointer.clone() : new THREE.Vector2(0, 0),
      };
    },
    restoreStageState(stage, state) {
      stage.plane.rotation.copy(state.rot);
      if (stage.material.uniforms.uTime) stage.material.uniforms.uTime.value = state.uTime;
      if (stage.material.uniforms.uPointer?.value instanceof THREE.Vector2) {
        stage.material.uniforms.uPointer.value.copy(state.pointer);
      }
    },
  });
}
