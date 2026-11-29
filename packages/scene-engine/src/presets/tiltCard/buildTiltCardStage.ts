import * as THREE from 'three';
import type { CanvasSurfaceLike, TiltCardParams } from '../../types/sceneEngineTypes.js';
import { paintTiltCardSurface } from './paintTiltCardSurface.js';
import { TILT_CARD_HERO_KEYFRAME } from './tiltCardPreset.js';
import { TILT_CARD_FRAGMENT_SHADER, TILT_CARD_VERTEX_SHADER } from './tiltCardShader.js';

export const TILT_CARD_HERO_POSE = {
  elapsedSec: TILT_CARD_HERO_KEYFRAME.presetPose?.elapsedSec ?? 1.65,
  pitchRad: TILT_CARD_HERO_KEYFRAME.presetPose?.pitchRad ?? -0.14,
  yawRad: TILT_CARD_HERO_KEYFRAME.presetPose?.yawRad ?? 0.22,
  rollRad: TILT_CARD_HERO_KEYFRAME.presetPose?.rollRad ?? -0.04,
} as const;

// Dựng cây cảnh Three.js (thẻ kính ShaderMaterial, khung kim loại, vòng nền và ánh sáng).
export function buildTiltCardStage(
  width: number,
  height: number,
  params: TiltCardParams,
  createCanvas: () => CanvasSurfaceLike,
) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#09090B');

  const camera = new THREE.PerspectiveCamera(TILT_CARD_HERO_KEYFRAME.fovDeg, width / height, 0.1, 50);
  camera.position.set(...TILT_CARD_HERO_KEYFRAME.cameraPosition);
  camera.lookAt(...TILT_CARD_HERO_KEYFRAME.cameraTarget);

  const cardSurface = createCanvas();
  cardSurface.width = 960;
  cardSurface.height = 1200;
  paintTiltCardSurface(cardSurface, params);
  const cardTexture = new THREE.CanvasTexture(cardSurface as unknown as HTMLCanvasElement);
  cardTexture.colorSpace = THREE.SRGBColorSpace;
  cardTexture.anisotropy = 4;

  const frontMaterial = new THREE.ShaderMaterial({
    vertexShader: TILT_CARD_VERTEX_SHADER,
    fragmentShader: TILT_CARD_FRAGMENT_SHADER,
    uniforms: {
      uCardTexture: { value: cardTexture },
      uAccentColor: { value: new THREE.Color(params.accentColor) },
      uLightIntensity: { value: params.lightIntensity },
      uTime: { value: TILT_CARD_HERO_POSE.elapsedSec },
    },
  });

  const cardGroup = new THREE.Group();
  const frontMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.875), frontMaterial);
  frontMesh.position.z = 0.045;
  const chassisMat = new THREE.MeshStandardMaterial({ color: '#18181B', metalness: 0.78, roughness: 0.25 });
  cardGroup.add(frontMesh, new THREE.Mesh(new THREE.BoxGeometry(2.36, 2.935, 0.08), chassisMat));

  const ringMat = new THREE.MeshBasicMaterial({
    color: params.accentColor,
    transparent: true,
    opacity: 0.35,
  });
  const backRing = new THREE.Mesh(new THREE.RingGeometry(1.45, 1.48, 64), ringMat);
  backRing.position.z = -0.35;

  const keyLight = new THREE.DirectionalLight('#FFFFFF', 2.4);
  keyLight.position.set(2.5, 3.2, 4.0);
  const accentLight = new THREE.PointLight(params.accentColor, 4.0, 10);
  accentLight.position.set(-2.2, -1.6, 2.6);
  scene.add(backRing, cardGroup, keyLight, accentLight, new THREE.AmbientLight('#FFFFFF', 0.45));

  return { scene, camera, cardSurface, cardTexture, cardGroup, frontMaterial, backRing, accentLight };
}

export type TiltCardStage = ReturnType<typeof buildTiltCardStage>;
