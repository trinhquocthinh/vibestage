import type { HeroKeyframe, ParameterGroups, SceneParameterValue } from '@vibestage/contracts';
import * as THREE from 'three';
import { MAX_EXPORT_DIMENSION } from '../../canvas2d/renderHeroPoster.js';
import type {
  CanvasSurfaceLike,
  CreateSceneOptions,
  SceneContainerLike,
  SceneEngineController,
  SceneParamUpdateResult,
  WebGLRendererLike,
} from '../../types/sceneEngineTypes.js';
import { clampFrameDelta } from '../../webgl/clampFrameDelta.js';
import { disposeSceneResources } from '../../webgl/disposeSceneResources.js';
import { disposeThreeRenderer } from '../../webgl/disposeThreeScene.js';
import { arePresetParamsEqual } from './resolvePresetParams.js';

interface ThreePresetStageBase {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
}

interface LiveFrameContext<TParams> {
  readonly elapsedSec: number;
  readonly pointerCurrent: { x: number; y: number };
  readonly pointerTarget: { readonly x: number; readonly y: number };
  readonly params: TParams;
}

interface ThreePresetDefinition<TParams, TStage extends ThreePresetStageBase, TSnapshotState> {
  readonly presetId: string;
  readonly slug: string;
  readonly schemaVersion: number;
  readonly parameterGroups: ParameterGroups;
  readonly defaultParams: TParams;
  readonly heroKeyframe: HeroKeyframe;
  readonly resolveParams: (
    patch: Partial<TParams> | Record<string, unknown> | undefined,
    previous: TParams,
  ) => SceneParamUpdateResult<TParams>;
  readonly buildStage: (
    width: number,
    height: number,
    params: TParams,
    createCanvas: () => CanvasSurfaceLike,
  ) => TStage;
  readonly applyParams: (stage: TStage, params: TParams, previous?: TParams) => void;
  readonly renderHeroPose: (stage: TStage, renderer: WebGLRendererLike) => void;
  readonly renderLiveFrame: (
    stage: TStage,
    renderer: WebGLRendererLike,
    context: LiveFrameContext<TParams>,
  ) => void;
  readonly captureStageState: (stage: TStage) => TSnapshotState;
  readonly restoreStageState: (stage: TStage, state: TSnapshotState) => void;
}

const defaultCreateRenderer = (): WebGLRendererLike =>
  new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  });

const defaultCreateCanvas = (): CanvasSurfaceLike => document.createElement('canvas');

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

function captureHeroKeyframeSnapshot<TParams, TStage extends ThreePresetStageBase, TSnapshotState>(
  def: ThreePresetDefinition<TParams, TStage, TSnapshotState>,
  stage: TStage,
  renderer: WebGLRendererLike,
  createCanvas: () => CanvasSurfaceLike,
  viewport: { readonly width: number; readonly height: number },
  targetWidth: number,
  targetHeight: number,
): CanvasSurfaceLike {
  const validDim = (n: number) => Number.isFinite(n) && n > 0 && n <= MAX_EXPORT_DIMENSION;
  if (!validDim(targetWidth) || !validDim(targetHeight)) {
    throw new RangeError(
      `Kích thước chụp HeroKeyframe phải dương hữu hạn và không vượt quá ${MAX_EXPORT_DIMENSION}.`,
    );
  }
  const { camera } = stage;
  const prev = {
    dpr: renderer.getPixelRatio(),
    pos: camera.position.clone(),
    quat: camera.quaternion.clone(),
    fov: camera.fov,
    aspect: camera.aspect,
    stageState: def.captureStageState(stage),
  };
  try {
    renderer.setPixelRatio(1);
    camera.position.set(...def.heroKeyframe.cameraPosition);
    camera.lookAt(...def.heroKeyframe.cameraTarget);
    camera.fov = def.heroKeyframe.fovDeg;
    camera.aspect = targetWidth / targetHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(targetWidth, targetHeight, false);
    def.renderHeroPose(stage, renderer);
    const snapshot = Object.assign(createCanvas(), { width: targetWidth, height: targetHeight });
    snapshot.getContext('2d')?.drawImage(renderer.domElement, 0, 0, targetWidth, targetHeight);
    return snapshot;
  } finally {
    camera.position.copy(prev.pos);
    camera.quaternion.copy(prev.quat);
    camera.fov = prev.fov;
    camera.aspect = prev.aspect;
    camera.updateProjectionMatrix();
    def.restoreStageState(stage, prev.stageState);
    renderer.setPixelRatio(prev.dpr);
    renderer.setSize(viewport.width, viewport.height, false);
  }
}

function disposePresetResources(
  timer: THREE.Timer,
  renderer: WebGLRendererLike,
  scene: THREE.Scene,
  keepRendererAlive: boolean,
): void {
  timer.dispose();
  if (keepRendererAlive) disposeSceneResources(scene, { renderer, clearRoot: true });
  else disposeThreeRenderer(renderer, scene, true);
  renderer.domElement.remove?.();
}

function resizeStageViewport(
  stage: ThreePresetStageBase,
  renderer: WebGLRendererLike,
  viewport: { width: number; height: number },
  nextWidth: number,
  nextHeight: number,
): void {
  if (!Number.isFinite(nextWidth) || !Number.isFinite(nextHeight) || nextWidth < 1 || nextHeight < 1) return;
  viewport.width = nextWidth;
  viewport.height = nextHeight;
  stage.camera.aspect = nextWidth / nextHeight;
  stage.camera.updateProjectionMatrix();
  renderer.setSize(nextWidth, nextHeight, false);
}

function startPresetRuntime<
  TParams extends Record<string, SceneParameterValue>,
  TStage extends ThreePresetStageBase,
  TSnapshotState,
>(
  container: SceneContainerLike,
  options: CreateSceneOptions<TParams> | undefined,
  def: ThreePresetDefinition<TParams, TStage, TSnapshotState>,
) {
  const createCanvas = options?.createCanvas ?? defaultCreateCanvas;
  const renderer = options?.renderer ?? (options?.createRenderer ?? defaultCreateRenderer)();
  const dpr = options?.devicePixelRatio ?? (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
  const viewport = mountRenderer(container, renderer, dpr);
  const state = {
    params: def.resolveParams(options?.initialParams, def.defaultParams).params,
    reducedMotion: options?.reducedMotion ?? false,
    pointerTarget: { x: 0, y: 0 },
    pointerCurrent: { x: 0, y: 0 },
    elapsedSec: 0,
    disposed: false,
  };
  const stage = def.buildStage(viewport.width, viewport.height, state.params, createCanvas);
  const timer = new THREE.Timer();
  if (typeof document !== 'undefined') timer.connect(document);
  renderer.setAnimationLoop((timestampMs) => {
    timer.update(timestampMs);
    state.elapsedSec += clampFrameDelta(timer.getDelta());
    if (state.reducedMotion) return def.renderHeroPose(stage, renderer);
    def.renderLiveFrame(stage, renderer, state);
  });
  return { createCanvas, renderer, viewport, state, stage, timer };
}

// Dựng bộ điều khiển vòng đời Three.js dùng chung cho mọi mẫu cảnh WebGL (NFR-2 / BR-005).
export function createThreePresetController<
  TParams extends Record<string, SceneParameterValue>,
  TStage extends ThreePresetStageBase,
  TSnapshotState,
>(
  container: SceneContainerLike,
  options: CreateSceneOptions<TParams> | undefined,
  def: ThreePresetDefinition<TParams, TStage, TSnapshotState>,
): SceneEngineController<TParams> {
  const { createCanvas, renderer, viewport, state, stage, timer } = startPresetRuntime(
    container,
    options,
    def,
  );
  const keepAlive = options?.keepRendererAliveOnDispose === true;
  return {
    presetId: def.presetId,
    slug: def.slug,
    schemaVersion: def.schemaVersion,
    parameterGroups: def.parameterGroups,
    defaultParams: def.defaultParams,
    heroKeyframe: def.heroKeyframe,
    getParams: () => ({ ...state.params }),
    updateParams(patch) {
      const previousParams = state.params;
      const resolved = def.resolveParams(patch, previousParams);
      if (resolved.ok) {
        state.params = resolved.params;
        if (!state.disposed && !arePresetParamsEqual(previousParams, state.params)) {
          def.applyParams(stage, state.params, previousParams);
        }
      }
      return resolved;
    },
    setPointerTilt(nx, ny) {
      if (state.disposed || !Number.isFinite(nx) || !Number.isFinite(ny)) return;
      state.pointerTarget = { x: Math.max(-1, Math.min(1, nx)), y: Math.max(-1, Math.min(1, ny)) };
    },
    setReducedMotion: (reduced) => {
      if (!state.disposed) state.reducedMotion = reduced;
    },
    resize: (w, h) => {
      if (!state.disposed) resizeStageViewport(stage, renderer, viewport, w, h);
    },
    renderAtHeroKeyframe: (w, h) =>
      captureHeroKeyframeSnapshot(def, stage, renderer, createCanvas, viewport, w, h),
    dispose() {
      if (state.disposed) return;
      state.disposed = true;
      disposePresetResources(timer, renderer, stage.scene, keepAlive);
    },
  };
}
