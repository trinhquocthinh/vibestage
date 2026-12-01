import * as THREE from 'three';
import type {
  CreateFlipCardSceneOptions,
  FlipCardParams,
  SceneContainerLike,
  SceneEngineController,
  WebGLRendererLike,
} from '../../types/sceneEngineTypes.js';
import { createThreePresetController } from '../shared/createThreePresetController.js';
import { buildFlipCardStage, FLIP_CARD_HERO_POSE, type FlipCardStage } from './buildFlipCardStage.js';
import {
  DEFAULT_FLIP_CARD_PARAMS,
  FLIP_CARD_HERO_KEYFRAME,
  FLIP_CARD_PARAMETER_GROUPS,
  FLIP_CARD_PRESET_ID,
  FLIP_CARD_SCHEMA_VERSION,
  FLIP_CARD_SLUG,
  resolveFlipCardParams,
} from './flipCardPreset.js';
import { paintFlipCardBack, paintFlipCardFront } from './paintFlipCardSurface.js';

function applyFlipCardParams(stage: FlipCardStage, params: FlipCardParams): void {
  stage.currentParams = params;
  paintFlipCardFront(stage.frontSurface, params);
  stage.frontTexture.needsUpdate = true;
  paintFlipCardBack(stage.backSurface, params);
  stage.backTexture.needsUpdate = true;

  for (const mat of [stage.frontMaterial, stage.backMaterial]) {
    if (mat.uniforms.uAccentColor?.value instanceof THREE.Color) {
      mat.uniforms.uAccentColor.value.set(params.accentColor);
    }
  }
  stage.rimMaterial.color.set(params.accentColor);
  stage.haloMaterial.color.set(params.accentColor);
}

function renderFlipCardPose(
  stage: FlipCardStage,
  renderer: WebGLRendererLike,
  elapsedSec: number,
  pitchRad: number,
  yawRad: number,
  rollRad: number,
): void {
  for (const mat of [stage.frontMaterial, stage.backMaterial]) {
    if (mat.uniforms.uTime) mat.uniforms.uTime.value = elapsedSec;
    if (mat.uniforms.uFlipAngle) mat.uniforms.uFlipAngle.value = yawRad;
  }
  stage.cardPivot.rotation.set(pitchRad, yawRad, rollRad);
  renderer.render(stage.scene, stage.camera);
}

function renderFlipCardLiveStep(
  stage: FlipCardStage,
  renderer: WebGLRendererLike,
  elapsedSec: number,
  pointerCurrent: { x: number; y: number },
  pointerTarget: { readonly x: number; readonly y: number },
  params: FlipCardParams,
): void {
  pointerCurrent.x += (pointerTarget.x - pointerCurrent.x) * 0.09;
  pointerCurrent.y += (pointerTarget.y - pointerCurrent.y) * 0.09;
  const orbitYaw =
    FLIP_CARD_HERO_POSE.yawRad +
    params.flipProgress * Math.PI +
    Math.sin(elapsedSec * params.autoFlipSpeed * 1.4) * 0.32 +
    pointerCurrent.x * 0.28;
  const tiltPitch = FLIP_CARD_HERO_POSE.pitchRad - pointerCurrent.y * 0.16;
  const tiltRoll = FLIP_CARD_HERO_POSE.rollRad + Math.cos(elapsedSec * 0.75) * 0.015;
  renderFlipCardPose(stage, renderer, elapsedSec, tiltPitch, orbitYaw, tiltRoll);
}

// Khởi tạo bộ điều khiển cảnh 3D Profile Flip Card hai mặt độc lập khỏi React và Hono.
export function createFlipCardScene(
  container: SceneContainerLike,
  options?: CreateFlipCardSceneOptions,
): SceneEngineController<FlipCardParams> {
  return createThreePresetController(container, options, {
    presetId: FLIP_CARD_PRESET_ID,
    slug: FLIP_CARD_SLUG,
    schemaVersion: FLIP_CARD_SCHEMA_VERSION,
    parameterGroups: FLIP_CARD_PARAMETER_GROUPS,
    defaultParams: DEFAULT_FLIP_CARD_PARAMS,
    heroKeyframe: FLIP_CARD_HERO_KEYFRAME,
    resolveParams: resolveFlipCardParams,
    buildStage: buildFlipCardStage,
    applyParams: applyFlipCardParams,
    renderHeroPose: (stage, renderer) =>
      renderFlipCardPose(
        stage,
        renderer,
        FLIP_CARD_HERO_POSE.elapsedSec,
        FLIP_CARD_HERO_POSE.pitchRad,
        FLIP_CARD_HERO_POSE.yawRad + stage.currentParams.flipProgress * Math.PI,
        FLIP_CARD_HERO_POSE.rollRad,
      ),
    renderLiveFrame: (stage, renderer, ctx) =>
      renderFlipCardLiveStep(
        stage,
        renderer,
        ctx.elapsedSec,
        ctx.pointerCurrent,
        ctx.pointerTarget,
        ctx.params,
      ),
    captureStageState: (stage) => ({
      rot: stage.cardPivot.rotation.clone(),
      uTime: stage.frontMaterial.uniforms.uTime?.value as number,
      uFlipAngle: stage.frontMaterial.uniforms.uFlipAngle?.value as number,
    }),
    restoreStageState(stage, state) {
      stage.cardPivot.rotation.copy(state.rot);
      for (const mat of [stage.frontMaterial, stage.backMaterial]) {
        if (mat.uniforms.uTime) mat.uniforms.uTime.value = state.uTime;
        if (mat.uniforms.uFlipAngle) mat.uniforms.uFlipAngle.value = state.uFlipAngle;
      }
    },
  });
}
