import * as THREE from 'three';
import type { CanvasSurfaceLike, CubeShowcaseParams } from '../../types/sceneEngineTypes.js';
import { CUBE_SHOWCASE_HERO_KEYFRAME } from './cubeShowcasePreset.js';
import { CUBE_SHOWCASE_FRAGMENT_SHADER, CUBE_SHOWCASE_VERTEX_SHADER } from './cubeShowcaseShader.js';
import {
  paintCubeFrontFace,
  paintCubeRightFace,
  paintCubeStructuralFace,
  paintCubeTopFace,
} from './paintCubeShowcaseSurface.js';

export const CUBE_SHOWCASE_HERO_POSE = {
  elapsedSec: CUBE_SHOWCASE_HERO_KEYFRAME.presetPose?.elapsedSec ?? 1.5,
  pitchRad: CUBE_SHOWCASE_HERO_KEYFRAME.presetPose?.pitchRad ?? 0.38,
  yawRad: CUBE_SHOWCASE_HERO_KEYFRAME.presetPose?.yawRad ?? -0.58,
  rollRad: CUBE_SHOWCASE_HERO_KEYFRAME.presetPose?.rollRad ?? 0.03,
} as const;

interface CubeFaceSlot {
  readonly surface: CanvasSurfaceLike;
  readonly texture: THREE.CanvasTexture;
  readonly material: THREE.ShaderMaterial;
}

function buildFaceSlot(
  createCanvas: () => CanvasSurfaceLike,
  size: number,
  params: CubeShowcaseParams,
  paint: (surface: CanvasSurfaceLike) => void,
): CubeFaceSlot {
  const surface = createCanvas();
  surface.width = size;
  surface.height = size;
  paint(surface);

  const texture = new THREE.CanvasTexture(surface as unknown as HTMLCanvasElement);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;

  const material = new THREE.ShaderMaterial({
    vertexShader: CUBE_SHOWCASE_VERTEX_SHADER,
    fragmentShader: CUBE_SHOWCASE_FRAGMENT_SHADER,
    uniforms: {
      uFaceTexture: { value: texture },
      uAccentColor: { value: new THREE.Color(params.accentColor) },
      uRimGlow: { value: params.rimGlow },
      uTime: { value: CUBE_SHOWCASE_HERO_POSE.elapsedSec },
    },
  });

  return { surface, texture, material };
}

// Dựng cây cảnh Three.js cho Interactive 3D Cube Showcase: khối 6 mặt dùng 4 ShaderMaterial và vòng quỹ đạo.
export function buildCubeShowcaseStage(
  width: number,
  height: number,
  params: CubeShowcaseParams,
  createCanvas: () => CanvasSurfaceLike,
) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#09090B');

  const camera = new THREE.PerspectiveCamera(CUBE_SHOWCASE_HERO_KEYFRAME.fovDeg, width / height, 0.1, 50);
  camera.position.set(...CUBE_SHOWCASE_HERO_KEYFRAME.cameraPosition);
  camera.lookAt(...CUBE_SHOWCASE_HERO_KEYFRAME.cameraTarget);

  const front = buildFaceSlot(createCanvas, 768, params, (s) => paintCubeFrontFace(s, params));
  const right = buildFaceSlot(createCanvas, 768, params, (s) => paintCubeRightFace(s, params));
  const top = buildFaceSlot(createCanvas, 768, params, (s) => paintCubeTopFace(s, params));
  const structural = buildFaceSlot(createCanvas, 512, params, (s) =>
    paintCubeStructuralFace(s, params.accentColor),
  );

  // Thứ tự 6 mặt BoxGeometry: +X (phải), -X (trái), +Y (trên), -Y (dưới), +Z (trước), -Z (sau).
  const cubeMaterials = [
    right.material,
    structural.material,
    top.material,
    structural.material,
    front.material,
    structural.material,
  ];
  const cubeMesh = new THREE.Mesh(new THREE.BoxGeometry(1.88, 1.88, 1.88), cubeMaterials);
  const cubeGroup = new THREE.Group();
  cubeGroup.add(cubeMesh);

  const ringMaterial = new THREE.MeshBasicMaterial({
    color: params.accentColor,
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
  });
  const orbitRing = new THREE.Mesh(new THREE.RingGeometry(1.52, 1.55, 64), ringMaterial);
  orbitRing.position.z = -0.35;

  scene.add(orbitRing, cubeGroup);

  return {
    scene,
    camera,
    cubeGroup,
    orbitRing,
    ringMaterial,
    faces: { front, right, top, structural },
    faceMaterials: [front.material, right.material, top.material, structural.material] as const,
  };
}

export type CubeShowcaseStage = ReturnType<typeof buildCubeShowcaseStage>;
