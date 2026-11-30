import * as THREE from 'three';
import type { CanvasSurfaceLike, Win95CardParams } from '../../types/sceneEngineTypes.js';
import { paintWin95CardSurface } from './paintWin95CardSurface.js';
import { WIN95_CARD_HERO_KEYFRAME } from './win95CardPreset.js';
import { WIN95_CARD_FRAGMENT_SHADER, WIN95_CARD_VERTEX_SHADER } from './win95CardShader.js';

export const WIN95_CARD_HERO_POSE = {
  elapsedSec: WIN95_CARD_HERO_KEYFRAME.presetPose?.elapsedSec ?? 1.4,
  pitchRad: WIN95_CARD_HERO_KEYFRAME.presetPose?.pitchRad ?? -0.08,
  yawRad: WIN95_CARD_HERO_KEYFRAME.presetPose?.yawRad ?? 0.16,
  rollRad: WIN95_CARD_HERO_KEYFRAME.presetPose?.rollRad ?? -0.02,
} as const;

// Dựng cây cảnh Three.js cho mẫu Win95 Nostalgia Card (hộp thoại chính CRT + bóng cửa sổ tầng sau).
export function buildWin95CardStage(
  width: number,
  height: number,
  params: Win95CardParams,
  createCanvas: () => CanvasSurfaceLike,
) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#09090B');

  const camera = new THREE.PerspectiveCamera(WIN95_CARD_HERO_KEYFRAME.fovDeg, width / height, 0.1, 50);
  camera.position.set(...WIN95_CARD_HERO_KEYFRAME.cameraPosition);
  camera.lookAt(...WIN95_CARD_HERO_KEYFRAME.cameraTarget);

  const windowSurface = createCanvas();
  windowSurface.width = 960;
  windowSurface.height = 792;
  paintWin95CardSurface(windowSurface, params);
  const windowTexture = new THREE.CanvasTexture(windowSurface as unknown as HTMLCanvasElement);
  windowTexture.colorSpace = THREE.SRGBColorSpace;
  windowTexture.anisotropy = 4;

  const frontMaterial = new THREE.ShaderMaterial({
    vertexShader: WIN95_CARD_VERTEX_SHADER,
    fragmentShader: WIN95_CARD_FRAGMENT_SHADER,
    uniforms: {
      uWindowTexture: { value: windowTexture },
      uCrtScanline: { value: params.crtScanline },
      uTime: { value: WIN95_CARD_HERO_POSE.elapsedSec },
    },
  });
  const sideMaterial = new THREE.MeshStandardMaterial({
    color: '#808080',
    roughness: 0.65,
    metalness: 0.08,
  });

  const dialogMesh = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.98, 0.09), [
    sideMaterial,
    sideMaterial,
    sideMaterial,
    sideMaterial,
    frontMaterial,
    sideMaterial,
  ]);

  const shadowMesh = new THREE.Mesh(
    new THREE.BoxGeometry(2.32, 1.9, 0.04),
    new THREE.MeshStandardMaterial({ color: '#1A1A20', roughness: 0.85, metalness: 0.05 }),
  );
  shadowMesh.position.set(0.11, -0.11, -0.16);

  const windowGroup = new THREE.Group();
  windowGroup.add(dialogMesh, shadowMesh);

  const keyLight = new THREE.DirectionalLight('#FFFFFF', 1.9);
  keyLight.position.set(2.4, 2.8, 4.2);
  scene.add(windowGroup, keyLight, new THREE.AmbientLight('#FFFFFF', 0.65));

  return {
    scene,
    camera,
    windowSurface,
    windowTexture,
    windowGroup,
    frontMaterial,
  };
}

export type Win95CardStage = ReturnType<typeof buildWin95CardStage>;
