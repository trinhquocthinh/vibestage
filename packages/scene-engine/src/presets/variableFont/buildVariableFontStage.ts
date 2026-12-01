import * as THREE from 'three';
import type { CanvasSurfaceLike, VariableFontParams } from '../../types/sceneEngineTypes.js';
import { paintVariableFontSurface } from './paintVariableFontSurface.js';
import { VARIABLE_FONT_HERO_KEYFRAME } from './variableFontPreset.js';
import { VARIABLE_FONT_FRAGMENT_SHADER, VARIABLE_FONT_VERTEX_SHADER } from './variableFontShader.js';

export const VARIABLE_FONT_HERO_POSE = {
  elapsedSec: VARIABLE_FONT_HERO_KEYFRAME.presetPose?.elapsedSec ?? 1.45,
  pitchRad: VARIABLE_FONT_HERO_KEYFRAME.presetPose?.pitchRad ?? -0.06,
  yawRad: VARIABLE_FONT_HERO_KEYFRAME.presetPose?.yawRad ?? 0.11,
  rollRad: VARIABLE_FONT_HERO_KEYFRAME.presetPose?.rollRad ?? -0.02,
} as const;

// Dựng sân khấu Three.js cho mẫu Variable Kinetic Font: dải chữ biến thiên lượn sóng trên nền khung hậu.
export function buildVariableFontStage(
  width: number,
  height: number,
  params: VariableFontParams,
  createCanvas: () => CanvasSurfaceLike,
) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#09090B');

  const camera = new THREE.PerspectiveCamera(VARIABLE_FONT_HERO_KEYFRAME.fovDeg, width / height, 0.1, 50);
  camera.position.set(...VARIABLE_FONT_HERO_KEYFRAME.cameraPosition);
  camera.lookAt(...VARIABLE_FONT_HERO_KEYFRAME.cameraTarget);

  const specimenSurface = createCanvas();
  specimenSurface.width = 1024;
  specimenSurface.height = 1280;
  paintVariableFontSurface(specimenSurface, params);
  const specimenTexture = new THREE.CanvasTexture(specimenSurface as unknown as HTMLCanvasElement);
  specimenTexture.colorSpace = THREE.SRGBColorSpace;
  specimenTexture.anisotropy = 4;

  const shaderMaterial = new THREE.ShaderMaterial({
    vertexShader: VARIABLE_FONT_VERTEX_SHADER,
    fragmentShader: VARIABLE_FONT_FRAGMENT_SHADER,
    uniforms: {
      uSpecimenTexture: { value: specimenTexture },
      uInkColor: { value: new THREE.Color(params.inkColor) },
      uWeightContrast: { value: params.weightContrast },
      uWaveAmplitude: { value: params.waveAmplitude },
      uTime: { value: VARIABLE_FONT_HERO_POSE.elapsedSec },
      uPointer: { value: new THREE.Vector2(0, 0) },
    },
  });

  const ribbonMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.32, 2.9, 24, 32), shaderMaterial);
  const frameMaterial = new THREE.MeshBasicMaterial({ color: '#141418' });
  const frameMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.42, 3.0), frameMaterial);
  frameMesh.position.set(0, 0, -0.16);

  const ribbonGroup = new THREE.Group();
  ribbonGroup.add(ribbonMesh, frameMesh);
  scene.add(ribbonGroup);

  return {
    scene,
    camera,
    specimenSurface,
    specimenTexture,
    ribbonGroup,
    ribbonMesh,
    frameMesh,
    shaderMaterial,
    frameMaterial,
  };
}

export type VariableFontStage = ReturnType<typeof buildVariableFontStage>;
