import * as THREE from 'three';
import type { CanvasSurfaceLike, ConwayLifeParams } from '../../types/sceneEngineTypes.js';
import {
  createConwayAutomaton,
  createHeroConwaySnapshot,
  type ConwayAutomatonInstance,
  type ConwayBoardSnapshot,
} from './conwayAutomaton.js';
import { CONWAY_LIFE_HERO_KEYFRAME } from './conwayLifePreset.js';
import { paintConwayLifeSurface } from './paintConwayLifeSurface.js';

export const CONWAY_LIFE_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const CONWAY_LIFE_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uBoardTexture;
uniform vec3 uCellColor;
uniform float uGlowStrength;
uniform float uGridPulse;
uniform float uTime;

varying vec2 vUv;

void main() {
  vec3 board = texture2D(uBoardTexture, vUv).rgb;
  float luminance = dot(board, vec3(0.299, 0.587, 0.114));
  float sweep = 0.88 + 0.12 * sin(vUv.y * 24.0 - uTime * 2.2);
  float bloom = smoothstep(0.18, 0.88, luminance) * 0.24 * uGlowStrength * sweep;
  vec3 rimTint = uCellColor * (0.04 + 0.08 * uGridPulse) * uGlowStrength;
  float borderMask = 1.0 - smoothstep(0.46, 0.50, max(abs(vUv.x - 0.5), abs(vUv.y - 0.5)));
  vec3 finalColor = board + uCellColor * bloom + mix(rimTint, vec3(0.0), borderMask);
  gl_FragColor = vec4(finalColor, 1.0);
}
`;

export const CONWAY_LIFE_HERO_POSE = {
  elapsedSec: CONWAY_LIFE_HERO_KEYFRAME.presetPose?.elapsedSec ?? 2,
  pitchRad: CONWAY_LIFE_HERO_KEYFRAME.presetPose?.pitchRad ?? -0.05,
  yawRad: CONWAY_LIFE_HERO_KEYFRAME.presetPose?.yawRad ?? 0.09,
  rollRad: CONWAY_LIFE_HERO_KEYFRAME.presetPose?.rollRad ?? -0.015,
} as const;

export interface ConwayLifeStage {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly boardSurface: CanvasSurfaceLike;
  readonly boardTexture: THREE.CanvasTexture;
  readonly slabMesh: THREE.Mesh;
  readonly frontMaterial: THREE.ShaderMaterial;
  readonly rimMaterial: THREE.MeshStandardMaterial;
  automaton: ConwayAutomatonInstance;
  heroSnapshot: ConwayBoardSnapshot;
  currentParams: ConwayLifeParams;
  accumulator: number;
  lastElapsedSec: number;
  showingLiveBoard: boolean;
}

// Dựng phiến trưng bày 3D cho Conway Generative Background (canvas 2D B3/S23 + shader phát quang phosphor).
export function buildConwayLifeStage(
  width: number,
  height: number,
  params: ConwayLifeParams,
  createCanvas: () => CanvasSurfaceLike,
): ConwayLifeStage {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#09090B');

  const camera = new THREE.PerspectiveCamera(CONWAY_LIFE_HERO_KEYFRAME.fovDeg, width / height, 0.1, 50);
  camera.position.set(...CONWAY_LIFE_HERO_KEYFRAME.cameraPosition);
  camera.lookAt(...CONWAY_LIFE_HERO_KEYFRAME.cameraTarget);

  const automaton = createConwayAutomaton(params.cellDensity, params.headline);
  const heroSnapshot = createHeroConwaySnapshot(params.cellDensity, params.headline);
  const boardSurface = createCanvas();
  boardSurface.width = 960;
  boardSurface.height = 1200;
  paintConwayLifeSurface(boardSurface, automaton.snapshot(), params);

  const boardTexture = new THREE.CanvasTexture(boardSurface as unknown as HTMLCanvasElement);
  boardTexture.colorSpace = THREE.SRGBColorSpace;
  boardTexture.anisotropy = 4;

  const frontMaterial = new THREE.ShaderMaterial({
    vertexShader: CONWAY_LIFE_VERTEX_SHADER,
    fragmentShader: CONWAY_LIFE_FRAGMENT_SHADER,
    uniforms: {
      uBoardTexture: { value: boardTexture },
      uCellColor: { value: new THREE.Color(params.cellColor) },
      uGlowStrength: { value: params.glowStrength },
      uGridPulse: { value: 0 },
      uTime: { value: CONWAY_LIFE_HERO_POSE.elapsedSec },
    },
  });
  const rimMaterial = new THREE.MeshStandardMaterial({ color: '#18181B', roughness: 0.45, metalness: 0.25 });
  const slabMesh = new THREE.Mesh(new THREE.BoxGeometry(2.34, 2.92, 0.08), [
    rimMaterial,
    rimMaterial,
    rimMaterial,
    rimMaterial,
    frontMaterial,
    rimMaterial,
  ]);
  const keyLight = new THREE.DirectionalLight('#FFFFFF', 1.8);
  keyLight.position.set(2.2, 2.5, 4.0);
  scene.add(new THREE.AmbientLight('#D4D4D8', 0.8), keyLight, slabMesh);

  return {
    scene,
    camera,
    boardSurface,
    boardTexture,
    slabMesh,
    frontMaterial,
    rimMaterial,
    automaton,
    heroSnapshot,
    currentParams: params,
    accumulator: 0,
    lastElapsedSec: 0,
    showingLiveBoard: true,
  };
}
