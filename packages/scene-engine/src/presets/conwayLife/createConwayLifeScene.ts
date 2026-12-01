import * as THREE from 'three';
import type {
  ConwayLifeParams,
  CreateConwayLifeSceneOptions,
  SceneContainerLike,
  SceneEngineController,
  WebGLRendererLike,
} from '../../types/sceneEngineTypes.js';
import { createThreePresetController } from '../shared/createThreePresetController.js';
import { buildConwayLifeStage, CONWAY_LIFE_HERO_POSE, type ConwayLifeStage } from './buildConwayLifeStage.js';
import { createConwayAutomaton, createHeroConwaySnapshot } from './conwayAutomaton.js';
import {
  CONWAY_LIFE_HERO_KEYFRAME,
  CONWAY_LIFE_PARAMETER_GROUPS,
  CONWAY_LIFE_PRESET_ID,
  CONWAY_LIFE_SCHEMA_VERSION,
  CONWAY_LIFE_SLUG,
  DEFAULT_CONWAY_LIFE_PARAMS,
  resolveConwayLifeParams,
} from './conwayLifePreset.js';
import { paintConwayLifeSurface } from './paintConwayLifeSurface.js';

function applyConwayParams(
  stage: ConwayLifeStage,
  params: ConwayLifeParams,
  previous?: ConwayLifeParams,
): void {
  const seedChanged =
    !previous || previous.cellDensity !== params.cellDensity || previous.headline !== params.headline;
  stage.currentParams = params;
  if (seedChanged) {
    stage.automaton = createConwayAutomaton(params.cellDensity, params.headline);
    stage.heroSnapshot = createHeroConwaySnapshot(params.cellDensity, params.headline);
    stage.accumulator = 0;
  }
  const activeBoard = stage.showingLiveBoard ? stage.automaton.snapshot() : stage.heroSnapshot;
  paintConwayLifeSurface(stage.boardSurface, activeBoard, params);
  stage.boardTexture.needsUpdate = true;

  const { uniforms } = stage.frontMaterial;
  if (uniforms.uCellColor?.value instanceof THREE.Color) {
    uniforms.uCellColor.value.set(params.cellColor);
  }
  if (uniforms.uGlowStrength) uniforms.uGlowStrength.value = params.glowStrength;
}

function renderSlabFrame(
  stage: ConwayLifeStage,
  renderer: WebGLRendererLike,
  pose: { elapsedSec: number; pitchRad: number; yawRad: number; rollRad: number },
  pulse: number,
): void {
  const { uniforms } = stage.frontMaterial;
  if (uniforms.uTime) uniforms.uTime.value = pose.elapsedSec;
  if (uniforms.uGridPulse) uniforms.uGridPulse.value = pulse;
  stage.slabMesh.rotation.set(pose.pitchRad, pose.yawRad, pose.rollRad);
  renderer.render(stage.scene, stage.camera);
}

function renderConwayLiveStep(
  stage: ConwayLifeStage,
  renderer: WebGLRendererLike,
  elapsedSec: number,
  pointerCurrent: { x: number; y: number },
  pointerTarget: { readonly x: number; readonly y: number },
  params: ConwayLifeParams,
): void {
  const dt = Math.max(0, elapsedSec - stage.lastElapsedSec);
  stage.lastElapsedSec = elapsedSec;
  stage.accumulator += dt;
  const stepInterval = 1 / params.simulationSpeed;
  let stepped = false;
  for (let steps = 0; steps < 2 && stage.accumulator >= stepInterval; steps += 1) {
    stage.accumulator -= stepInterval;
    stage.automaton.step();
    stepped = true;
  }
  if (!stage.showingLiveBoard || stepped) {
    paintConwayLifeSurface(stage.boardSurface, stage.automaton.snapshot(), params);
    stage.boardTexture.needsUpdate = true;
    stage.showingLiveBoard = true;
  }
  pointerCurrent.x += (pointerTarget.x - pointerCurrent.x) * 0.08;
  pointerCurrent.y += (pointerTarget.y - pointerCurrent.y) * 0.08;
  renderSlabFrame(
    stage,
    renderer,
    {
      elapsedSec,
      pitchRad: CONWAY_LIFE_HERO_POSE.pitchRad - pointerCurrent.y * 0.14,
      yawRad: CONWAY_LIFE_HERO_POSE.yawRad + pointerCurrent.x * 0.16,
      rollRad: CONWAY_LIFE_HERO_POSE.rollRad + Math.sin(elapsedSec * 0.6) * 0.012,
    },
    Math.min(1, stage.accumulator / stepInterval),
  );
}

// Khởi tạo bộ điều khiển cảnh Conway Generative Background độc lập khỏi React và Hono.
export function createConwayLifeScene(
  container: SceneContainerLike,
  options?: CreateConwayLifeSceneOptions,
): SceneEngineController<ConwayLifeParams> {
  return createThreePresetController(container, options, {
    presetId: CONWAY_LIFE_PRESET_ID,
    slug: CONWAY_LIFE_SLUG,
    schemaVersion: CONWAY_LIFE_SCHEMA_VERSION,
    parameterGroups: CONWAY_LIFE_PARAMETER_GROUPS,
    defaultParams: DEFAULT_CONWAY_LIFE_PARAMS,
    heroKeyframe: CONWAY_LIFE_HERO_KEYFRAME,
    resolveParams: resolveConwayLifeParams,
    buildStage: buildConwayLifeStage,
    applyParams: applyConwayParams,
    renderHeroPose(stage, renderer) {
      if (stage.showingLiveBoard) {
        paintConwayLifeSurface(stage.boardSurface, stage.heroSnapshot, stage.currentParams);
        stage.boardTexture.needsUpdate = true;
        stage.showingLiveBoard = false;
      }
      renderSlabFrame(stage, renderer, CONWAY_LIFE_HERO_POSE, 0);
    },
    renderLiveFrame: (stage, renderer, ctx) =>
      renderConwayLiveStep(
        stage,
        renderer,
        ctx.elapsedSec,
        ctx.pointerCurrent,
        ctx.pointerTarget,
        ctx.params,
      ),
    captureStageState: (stage) => ({
      rot: stage.slabMesh.rotation.clone(),
      uTime: stage.frontMaterial.uniforms.uTime?.value as number,
      uGridPulse: stage.frontMaterial.uniforms.uGridPulse?.value as number,
      showingLiveBoard: stage.showingLiveBoard,
    }),
    restoreStageState(stage, state) {
      stage.slabMesh.rotation.copy(state.rot);
      if (stage.frontMaterial.uniforms.uTime) stage.frontMaterial.uniforms.uTime.value = state.uTime;
      if (stage.frontMaterial.uniforms.uGridPulse) {
        stage.frontMaterial.uniforms.uGridPulse.value = state.uGridPulse;
      }
      if (state.showingLiveBoard && !stage.showingLiveBoard) {
        paintConwayLifeSurface(stage.boardSurface, stage.automaton.snapshot(), stage.currentParams);
        stage.boardTexture.needsUpdate = true;
        stage.showingLiveBoard = true;
      }
    },
  });
}
