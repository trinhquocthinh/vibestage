import * as THREE from 'three';
import type { CanvasSurfaceLike, GlitchTypeParams } from '../../types/sceneEngineTypes.js';
import { GLITCH_TYPE_HERO_KEYFRAME } from './glitchTypePreset.js';
import { GLITCH_TYPE_FRAGMENT_SHADER, GLITCH_TYPE_VERTEX_SHADER } from './glitchTypeShader.js';
import { paintGlitchTypeSurface } from './paintGlitchTypeSurface.js';

export const GLITCH_TYPE_HERO_POSE = {
  elapsedSec: GLITCH_TYPE_HERO_KEYFRAME.presetPose?.elapsedSec ?? 1.35,
  pitchRad: GLITCH_TYPE_HERO_KEYFRAME.presetPose?.pitchRad ?? 0.04,
  yawRad: GLITCH_TYPE_HERO_KEYFRAME.presetPose?.yawRad ?? -0.07,
  rollRad: GLITCH_TYPE_HERO_KEYFRAME.presetPose?.rollRad ?? 0,
} as const;

// Dựng cây cảnh Three.js cho mẫu Glitch Kinetic Type (mặt phẳng ShaderMaterial + texture chữ 2D).
export function buildGlitchTypeStage(
  width: number,
  height: number,
  params: GlitchTypeParams,
  createCanvas: () => CanvasSurfaceLike,
) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#09090B');

  const camera = new THREE.PerspectiveCamera(GLITCH_TYPE_HERO_KEYFRAME.fovDeg, width / height, 0.1, 50);
  camera.position.set(...GLITCH_TYPE_HERO_KEYFRAME.cameraPosition);
  camera.lookAt(...GLITCH_TYPE_HERO_KEYFRAME.cameraTarget);

  const textSurface = createCanvas();
  textSurface.width = 1024;
  textSurface.height = 1280;
  paintGlitchTypeSurface(textSurface, params);
  const textTexture = new THREE.CanvasTexture(textSurface as unknown as HTMLCanvasElement);
  textTexture.colorSpace = THREE.SRGBColorSpace;
  textTexture.anisotropy = 4;

  const material = new THREE.ShaderMaterial({
    vertexShader: GLITCH_TYPE_VERTEX_SHADER,
    fragmentShader: GLITCH_TYPE_FRAGMENT_SHADER,
    uniforms: {
      uTextTexture: { value: textTexture },
      uAccentColor: { value: new THREE.Color(params.accentColor) },
      uGlitchIntensity: { value: params.glitchIntensity },
      uWaveSpeed: { value: params.waveSpeed },
      uTime: { value: GLITCH_TYPE_HERO_POSE.elapsedSec },
      uPointer: { value: new THREE.Vector2(0, 0) },
    },
  });

  const plane = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 3.0), material);
  scene.add(plane);

  return { scene, camera, textSurface, textTexture, plane, material };
}

export type GlitchTypeStage = ReturnType<typeof buildGlitchTypeStage>;
