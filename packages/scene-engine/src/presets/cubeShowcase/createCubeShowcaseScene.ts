import * as THREE from 'three';
import type {
  CreateCubeShowcaseSceneOptions,
  CubeShowcaseParams,
  SceneContainerLike,
  SceneEngineController,
  WebGLRendererLike,
} from '../../types/sceneEngineTypes.js';
import { createThreePresetController } from '../shared/createThreePresetController.js';
import {
  buildCubeShowcaseStage,
  CUBE_SHOWCASE_HERO_POSE,
  type CubeShowcaseStage,
} from './buildCubeShowcaseStage.js';
import {
  CUBE_SHOWCASE_HERO_KEYFRAME,
  CUBE_SHOWCASE_PARAMETER_GROUPS,
  CUBE_SHOWCASE_PRESET_ID,
  CUBE_SHOWCASE_SCHEMA_VERSION,
  CUBE_SHOWCASE_SLUG,
  DEFAULT_CUBE_SHOWCASE_PARAMS,
  resolveCubeShowcaseParams,
} from './cubeShowcasePreset.js';
import {
  paintCubeFrontFace,
  paintCubeRightFace,
  paintCubeStructuralFace,
  paintCubeTopFace,
} from './paintCubeShowcaseSurface.js';

const HERO_RING_ROTATION = { x: 0.36, y: -0.28, z: 0.14 } as const;

function applyStageParams(
  stage: CubeShowcaseStage,
  params: CubeShowcaseParams,
  previous?: CubeShowcaseParams,
): void {
  const { front, right, top, structural } = stage.faces;
  const accentChanged = !previous || previous.accentColor !== params.accentColor;

  if (accentChanged || previous.primaryTitle !== params.primaryTitle) {
    paintCubeFrontFace(front.surface, params);
    front.texture.needsUpdate = true;
  }
  if (accentChanged || previous.secondaryMetric !== params.secondaryMetric) {
    paintCubeRightFace(right.surface, params);
    right.texture.needsUpdate = true;
  }
  if (accentChanged || previous.topBadge !== params.topBadge) {
    paintCubeTopFace(top.surface, params);
    top.texture.needsUpdate = true;
  }
  if (accentChanged) {
    paintCubeStructuralFace(structural.surface, params.accentColor);
    structural.texture.needsUpdate = true;
  }

  for (const material of stage.faceMaterials) {
    if (material.uniforms.uAccentColor) {
      material.uniforms.uAccentColor.value = new THREE.Color(params.accentColor);
    }
    if (material.uniforms.uRimGlow) {
      material.uniforms.uRimGlow.value = params.rimGlow;
    }
  }
  stage.ringMaterial.color.set(params.accentColor);
}

function setFaceShaderTime(stage: CubeShowcaseStage, timeSec: number): void {
  for (const material of stage.faceMaterials) {
    if (material.uniforms.uTime) material.uniforms.uTime.value = timeSec;
  }
}

function renderHeroCubePose(stage: CubeShowcaseStage, renderer: WebGLRendererLike): void {
  setFaceShaderTime(stage, CUBE_SHOWCASE_HERO_POSE.elapsedSec);
  stage.cubeGroup.rotation.set(
    CUBE_SHOWCASE_HERO_POSE.pitchRad,
    CUBE_SHOWCASE_HERO_POSE.yawRad,
    CUBE_SHOWCASE_HERO_POSE.rollRad,
  );
  stage.orbitRing.rotation.set(HERO_RING_ROTATION.x, HERO_RING_ROTATION.y, HERO_RING_ROTATION.z);
  renderer.render(stage.scene, stage.camera);
}

// Khởi tạo bộ điều khiển cảnh Interactive 3D Cube Showcase độc lập khỏi React và Hono.
export function createCubeShowcaseScene(
  container: SceneContainerLike,
  options?: CreateCubeShowcaseSceneOptions,
): SceneEngineController<CubeShowcaseParams> {
  return createThreePresetController(container, options, {
    presetId: CUBE_SHOWCASE_PRESET_ID,
    slug: CUBE_SHOWCASE_SLUG,
    schemaVersion: CUBE_SHOWCASE_SCHEMA_VERSION,
    parameterGroups: CUBE_SHOWCASE_PARAMETER_GROUPS,
    defaultParams: DEFAULT_CUBE_SHOWCASE_PARAMS,
    heroKeyframe: CUBE_SHOWCASE_HERO_KEYFRAME,
    resolveParams: resolveCubeShowcaseParams,
    buildStage: buildCubeShowcaseStage,
    applyParams: applyStageParams,
    renderHeroPose: renderHeroCubePose,
    renderLiveFrame(stage, renderer, { elapsedSec, pointerCurrent, pointerTarget, params }) {
      pointerCurrent.x += (pointerTarget.x - pointerCurrent.x) * 0.09;
      pointerCurrent.y += (pointerTarget.y - pointerCurrent.y) * 0.09;

      const spinAngle = elapsedSec * params.spinSpeed;
      setFaceShaderTime(stage, elapsedSec);
      stage.cubeGroup.rotation.set(
        CUBE_SHOWCASE_HERO_POSE.pitchRad + Math.sin(spinAngle * 0.65) * 0.16 - pointerCurrent.y * 0.55,
        CUBE_SHOWCASE_HERO_POSE.yawRad + spinAngle * 0.55 + pointerCurrent.x * 0.72,
        CUBE_SHOWCASE_HERO_POSE.rollRad + Math.cos(spinAngle * 0.4) * 0.04,
      );
      stage.orbitRing.rotation.set(
        HERO_RING_ROTATION.x + pointerCurrent.y * 0.18,
        HERO_RING_ROTATION.y - spinAngle * 0.22,
        HERO_RING_ROTATION.z - spinAngle * 0.18,
      );
      renderer.render(stage.scene, stage.camera);
    },
    captureStageState: (stage) => ({
      cubeRot: stage.cubeGroup.rotation.clone(),
      ringRot: stage.orbitRing.rotation.clone(),
      uTimes: stage.faceMaterials.map((m) => m.uniforms.uTime?.value as number),
    }),
    restoreStageState(stage, state) {
      stage.cubeGroup.rotation.copy(state.cubeRot);
      stage.orbitRing.rotation.copy(state.ringRot);
      stage.faceMaterials.forEach((m, index) => {
        if (m.uniforms.uTime) m.uniforms.uTime.value = state.uTimes[index];
      });
    },
  });
}
