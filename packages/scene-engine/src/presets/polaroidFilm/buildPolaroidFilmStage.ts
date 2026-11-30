import * as THREE from 'three';
import type { CanvasSurfaceLike, PolaroidFilmParams } from '../../types/sceneEngineTypes.js';
import { paintPolaroidPaperMargin, paintPolaroidPhotoArtwork } from './paintPolaroidFilmSurface.js';
import { POLAROID_FILM_HERO_KEYFRAME } from './polaroidFilmPreset.js';
import { POLAROID_FILM_FRAGMENT_SHADER, POLAROID_FILM_VERTEX_SHADER } from './polaroidFilmShader.js';

export const POLAROID_FILM_HERO_POSE = {
  elapsedSec: POLAROID_FILM_HERO_KEYFRAME.presetPose?.elapsedSec ?? 1.2,
  pitchRad: POLAROID_FILM_HERO_KEYFRAME.presetPose?.pitchRad ?? -0.07,
  yawRad: POLAROID_FILM_HERO_KEYFRAME.presetPose?.yawRad ?? 0.17,
  rollRad: POLAROID_FILM_HERO_KEYFRAME.presetPose?.rollRad ?? -0.078,
} as const;

function createSurfaceTexture(
  createCanvas: () => CanvasSurfaceLike,
  width: number,
  height: number,
  paint: (surface: CanvasSurfaceLike) => void,
) {
  const surface = createCanvas();
  surface.width = width;
  surface.height = height;
  paint(surface);
  const texture = new THREE.CanvasTexture(surface as unknown as HTMLCanvasElement);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { surface, texture };
}

// Dựng cây cảnh Three.js cho mẫu Polaroid Retro Film (khung giấy, ảnh shader, lề chú thích và ánh sáng).
export function buildPolaroidFilmStage(
  width: number,
  height: number,
  params: PolaroidFilmParams,
  createCanvas: () => CanvasSurfaceLike,
) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#09090B');

  const camera = new THREE.PerspectiveCamera(POLAROID_FILM_HERO_KEYFRAME.fovDeg, width / height, 0.1, 50);
  camera.position.set(...POLAROID_FILM_HERO_KEYFRAME.cameraPosition);
  camera.lookAt(...POLAROID_FILM_HERO_KEYFRAME.cameraTarget);

  const photo = createSurfaceTexture(createCanvas, 800, 800, (s) => paintPolaroidPhotoArtwork(s, params));
  const margin = createSurfaceTexture(createCanvas, 800, 140, (s) => paintPolaroidPaperMargin(s, params));

  const polaroidGroup = new THREE.Group();
  const paperMesh = new THREE.Mesh(
    new THREE.BoxGeometry(2.26, 2.74, 0.05),
    new THREE.MeshStandardMaterial({ color: '#F4F4F0', roughness: 0.72, metalness: 0.02 }),
  );
  const photoMaterial = new THREE.ShaderMaterial({
    vertexShader: POLAROID_FILM_VERTEX_SHADER,
    fragmentShader: POLAROID_FILM_FRAGMENT_SHADER,
    uniforms: {
      uPhotoTexture: { value: photo.texture },
      uToneTint: { value: new THREE.Color(params.filmTint) },
      uGrainAndWarmth: { value: params.grainAndWarmth },
      uTime: { value: POLAROID_FILM_HERO_POSE.elapsedSec },
    },
  });
  const photoMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.96, 1.96), photoMaterial);
  photoMesh.position.set(0, 0.24, 0.028);

  const marginMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2.14, 0.42),
    new THREE.MeshStandardMaterial({ map: margin.texture, roughness: 0.72, metalness: 0.02 }),
  );
  marginMesh.position.set(0, -1.04, 0.028);
  polaroidGroup.add(paperMesh, photoMesh, marginMesh);

  const keyLight = new THREE.DirectionalLight('#FFFFFF', 1.85);
  keyLight.position.set(2.2, 2.6, 4.0);
  scene.add(polaroidGroup, keyLight, new THREE.AmbientLight('#FFFFFF', 0.65));

  return {
    scene,
    camera,
    photoSurface: photo.surface,
    photoTexture: photo.texture,
    marginSurface: margin.surface,
    marginTexture: margin.texture,
    polaroidGroup,
    photoMaterial,
  };
}

export type PolaroidFilmStage = ReturnType<typeof buildPolaroidFilmStage>;
