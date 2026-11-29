import * as THREE from 'three';
import type {
  CanvasSurfaceLike,
  CreateTiltCardSceneOptions,
  SceneContainerLike,
  SceneEngineController,
  TiltCardParams,
  WebGLRendererLike,
} from '../../types/sceneEngineTypes.js';
import { clampFrameDelta } from '../../webgl/clampFrameDelta.js';
import { disposeSceneResources } from '../../webgl/disposeSceneResources.js';
import { disposeThreeRenderer } from '../../webgl/disposeThreeScene.js';
import { buildTiltCardStage, TILT_CARD_HERO_POSE, type TiltCardStage } from './buildTiltCardStage.js';
import { paintTiltCardSurface } from './paintTiltCardSurface.js';
import {
  DEFAULT_TILT_CARD_PARAMS,
  resolveTiltCardParams,
  TILT_CARD_HERO_KEYFRAME,
  TILT_CARD_PARAMETER_GROUPS,
  TILT_CARD_PRESET_ID,
  TILT_CARD_SLUG,
} from './tiltCardPreset.js';

const defaultCreateRenderer = (): WebGLRendererLike =>
  new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  });

const defaultCreateCanvas = (): CanvasSurfaceLike => document.createElement('canvas');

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

function captureHeroKeyframeSnapshot(
  stage: TiltCardStage,
  renderer: WebGLRendererLike,
  createCanvas: () => CanvasSurfaceLike,
  targetWidth: number,
  targetHeight: number,
): CanvasSurfaceLike {
  if (!Number.isFinite(targetWidth + targetHeight) || targetWidth <= 0 || targetHeight <= 0) {
    throw new RangeError('Kích thước chụp HeroKeyframe phải là số dương hữu hạn.');
  }
  const { camera, cardGroup, backRing, frontMaterial } = stage;
  const prev = {
    w: renderer.domElement.width,
    h: renderer.domElement.height,
    dpr: renderer.getPixelRatio(),
    pos: camera.position.clone(),
    quat: camera.quaternion.clone(),
    fov: camera.fov,
    aspect: camera.aspect,
    rot: cardGroup.rotation.clone(),
    ringZ: backRing.rotation.z,
    uTime: frontMaterial.uniforms.uTime?.value as number,
  };
  try {
    renderer.setPixelRatio(1);
    camera.position.set(...TILT_CARD_HERO_KEYFRAME.cameraPosition);
    camera.lookAt(...TILT_CARD_HERO_KEYFRAME.cameraTarget);
    camera.fov = TILT_CARD_HERO_KEYFRAME.fovDeg;
    camera.aspect = targetWidth / targetHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(targetWidth, targetHeight, false);
    renderStagePose(stage, renderer, TILT_CARD_HERO_POSE);

    const snapshot = createCanvas();
    snapshot.width = targetWidth;
    snapshot.height = targetHeight;
    snapshot.getContext('2d')?.drawImage(renderer.domElement, 0, 0, targetWidth, targetHeight);
    return snapshot;
  } finally {
    camera.position.copy(prev.pos);
    camera.quaternion.copy(prev.quat);
    camera.fov = prev.fov;
    camera.aspect = prev.aspect;
    camera.updateProjectionMatrix();
    cardGroup.rotation.copy(prev.rot);
    backRing.rotation.z = prev.ringZ;
    if (frontMaterial.uniforms.uTime) frontMaterial.uniforms.uTime.value = prev.uTime;
    renderer.setPixelRatio(prev.dpr);
    const scale = Math.max(prev.dpr, 0.001);
    renderer.setSize(Math.max(1, Math.round(prev.w / scale)), Math.max(1, Math.round(prev.h / scale)), false);
  }
}

function mountRenderer(container: SceneContainerLike, renderer: WebGLRendererLike, rawDpr: number) {
  const width = Math.max(300, container.clientWidth);
  const height = Math.max(300, container.clientHeight);
  renderer.setPixelRatio(Math.min(Math.max(rawDpr, 1), 2));
  renderer.setSize(width, height, false);
  if (renderer.domElement.style) {
    Object.assign(renderer.domElement.style, { width: '100%', height: '100%', display: 'block' });
  }
  container.appendChild(renderer.domElement);
  return { width, height };
}

function stepLiveFrame(
  stage: TiltCardStage,
  renderer: WebGLRendererLike,
  elapsedSec: number,
  ptr: { x: number; y: number },
  target: { x: number; y: number },
  depth: number,
): void {
  ptr.x += (target.x - ptr.x) * 0.08;
  ptr.y += (target.y - ptr.y) * 0.08;
  renderStagePose(stage, renderer, {
    elapsedSec,
    pitchRad: Math.cos(elapsedSec * 0.7) * 0.06 * depth - ptr.y * 0.28 * depth,
    yawRad: Math.sin(elapsedSec * 0.9) * 0.11 * depth + ptr.x * 0.34 * depth,
    rollRad: -ptr.x * 0.04 * depth,
  });
}

function disposeTiltCardResources(
  timer: THREE.Timer,
  renderer: WebGLRendererLike,
  scene: THREE.Scene,
  keepRendererAlive: boolean,
): void {
  timer.dispose();
  if (keepRendererAlive) {
    disposeSceneResources(scene, { renderer, clearRoot: true });
  } else {
    disposeThreeRenderer(renderer, scene, true);
  }
  renderer.domElement.remove?.();
}

// Khởi tạo bộ điều khiển cảnh 3D Glass Tilt Card độc lập hoàn toàn khỏi React và Hono.
export function createTiltCardScene(
  container: SceneContainerLike,
  options?: CreateTiltCardSceneOptions,
): SceneEngineController<TiltCardParams> {
  const createCanvas = options?.createCanvas ?? defaultCreateCanvas;
  const renderer = options?.renderer ?? (options?.createRenderer ?? defaultCreateRenderer)();
  const dpr = options?.devicePixelRatio ?? (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
  const { width, height } = mountRenderer(container, renderer, dpr);

  let params = resolveTiltCardParams(options?.initialParams, DEFAULT_TILT_CARD_PARAMS).params;
  let reducedMotion = options?.reducedMotion ?? false;
  let pointerTarget = { x: 0, y: 0 };
  const pointerCurrent = { x: 0, y: 0 };
  let elapsedSec = 0;

  const stage = buildTiltCardStage(width, height, params, createCanvas);
  const timer = new THREE.Timer();
  if (typeof document !== 'undefined') timer.connect(document);

  renderer.setAnimationLoop((timestampMs) => {
    timer.update(timestampMs);
    elapsedSec += clampFrameDelta(timer.getDelta());
    if (reducedMotion) return renderStagePose(stage, renderer, TILT_CARD_HERO_POSE);
    stepLiveFrame(stage, renderer, elapsedSec, pointerCurrent, pointerTarget, params.tiltDepth);
  });

  return {
    presetId: TILT_CARD_PRESET_ID,
    slug: TILT_CARD_SLUG,
    parameterGroups: TILT_CARD_PARAMETER_GROUPS,
    defaultParams: DEFAULT_TILT_CARD_PARAMS,
    heroKeyframe: TILT_CARD_HERO_KEYFRAME,
    getParams: () => ({ ...params }),
    updateParams(patch) {
      const resolved = resolveTiltCardParams(patch, params);
      if (resolved.ok) {
        params = resolved.params;
        applyStageParams(stage, params);
      }
      return resolved;
    },
    setPointerTilt(nx, ny) {
      pointerTarget = { x: Math.max(-1, Math.min(1, nx)), y: Math.max(-1, Math.min(1, ny)) };
    },
    setReducedMotion(reduced) {
      reducedMotion = reduced;
    },
    resize(nextWidth, nextHeight) {
      if (nextWidth < 1 || nextHeight < 1) return;
      stage.camera.aspect = nextWidth / nextHeight;
      stage.camera.updateProjectionMatrix();
      renderer.setSize(nextWidth, nextHeight, false);
    },
    renderAtHeroKeyframe: (w, h) => captureHeroKeyframeSnapshot(stage, renderer, createCanvas, w, h),
    dispose() {
      disposeTiltCardResources(timer, renderer, stage.scene, options?.keepRendererAliveOnDispose === true);
    },
  };
}
