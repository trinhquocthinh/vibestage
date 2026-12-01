import * as THREE from 'three';
import type { CanvasSurfaceLike, FlipCardParams } from '../../types/sceneEngineTypes.js';
import { FLIP_CARD_HERO_KEYFRAME } from './flipCardPreset.js';
import { paintFlipCardBack, paintFlipCardFront } from './paintFlipCardSurface.js';

export const FLIP_CARD_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const FLIP_CARD_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uFaceTexture;
uniform vec3 uAccentColor;
uniform float uFlipAngle;
uniform float uTime;

varying vec2 vUv;

void main() {
  vec3 tex = texture2D(uFaceTexture, vUv).rgb;
  float sweepCoord = vUv.x * 0.72 + vUv.y * 0.48 - uFlipAngle * 0.35 - uTime * 0.16;
  float sheen = pow(max(0.0, 1.0 - abs(fract(sweepCoord) - 0.5) * 4.5), 2.0);
  vec3 foil = uAccentColor * sheen * 0.22;
  gl_FragColor = vec4(tex + foil, 1.0);
}
`;

export const FLIP_CARD_HERO_POSE = {
  elapsedSec: FLIP_CARD_HERO_KEYFRAME.presetPose?.elapsedSec ?? 1.6,
  pitchRad: FLIP_CARD_HERO_KEYFRAME.presetPose?.pitchRad ?? -0.07,
  yawRad: FLIP_CARD_HERO_KEYFRAME.presetPose?.yawRad ?? 0.28,
  rollRad: FLIP_CARD_HERO_KEYFRAME.presetPose?.rollRad ?? -0.02,
} as const;

export interface FlipCardStage {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly frontSurface: CanvasSurfaceLike;
  readonly backSurface: CanvasSurfaceLike;
  readonly frontTexture: THREE.CanvasTexture;
  readonly backTexture: THREE.CanvasTexture;
  readonly cardPivot: THREE.Group;
  readonly cardMesh: THREE.Mesh;
  readonly haloRing: THREE.Mesh;
  readonly frontMaterial: THREE.ShaderMaterial;
  readonly backMaterial: THREE.ShaderMaterial;
  readonly rimMaterial: THREE.MeshStandardMaterial;
  readonly haloMaterial: THREE.MeshBasicMaterial;
  currentParams: FlipCardParams;
}

function buildFaceShaderMaterial(texture: THREE.CanvasTexture, accentColor: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: FLIP_CARD_VERTEX_SHADER,
    fragmentShader: FLIP_CARD_FRAGMENT_SHADER,
    uniforms: {
      uFaceTexture: { value: texture },
      uAccentColor: { value: new THREE.Color(accentColor) },
      uFlipAngle: { value: 0 },
      uTime: { value: FLIP_CARD_HERO_POSE.elapsedSec },
    },
  });
}

function createPreparedFace(
  createCanvas: () => CanvasSurfaceLike,
  paint: (surface: CanvasSurfaceLike) => void,
) {
  const surface = createCanvas();
  surface.width = 880;
  surface.height = 1100;
  paint(surface);
  const texture = new THREE.CanvasTexture(surface as unknown as HTMLCanvasElement);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { surface, texture };
}

// Dựng sân khấu Three.js cho mẫu 3D Profile Flip Card hai mặt kèm vòng quỹ đạo kim loại.
export function buildFlipCardStage(
  width: number,
  height: number,
  params: FlipCardParams,
  createCanvas: () => CanvasSurfaceLike,
): FlipCardStage {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#09090B');

  const camera = new THREE.PerspectiveCamera(FLIP_CARD_HERO_KEYFRAME.fovDeg, width / height, 0.1, 50);
  camera.position.set(...FLIP_CARD_HERO_KEYFRAME.cameraPosition);
  camera.lookAt(...FLIP_CARD_HERO_KEYFRAME.cameraTarget);

  const front = createPreparedFace(createCanvas, (s) => paintFlipCardFront(s, params));
  const back = createPreparedFace(createCanvas, (s) => paintFlipCardBack(s, params));

  const frontMaterial = buildFaceShaderMaterial(front.texture, params.accentColor);
  const backMaterial = buildFaceShaderMaterial(back.texture, params.accentColor);
  const rimMaterial = new THREE.MeshStandardMaterial({
    color: params.accentColor,
    roughness: 0.32,
    metalness: 0.68,
  });

  const cardMesh = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.75, 0.08), [
    rimMaterial,
    rimMaterial,
    rimMaterial,
    rimMaterial,
    frontMaterial,
    backMaterial,
  ]);
  const haloMaterial = new THREE.MeshBasicMaterial({ color: params.accentColor, side: THREE.DoubleSide });
  const haloRing = new THREE.Mesh(new THREE.RingGeometry(1.26, 1.29, 48), haloMaterial);
  haloRing.rotation.x = 1.12;

  const cardPivot = new THREE.Group();
  cardPivot.add(cardMesh, haloRing);
  const keyLight = new THREE.DirectionalLight('#FFFFFF', 2.0);
  keyLight.position.set(2.4, 2.8, 4.4);
  scene.add(new THREE.AmbientLight('#D4D4D8', 0.85), keyLight, cardPivot);

  return {
    scene,
    camera,
    frontSurface: front.surface,
    backSurface: back.surface,
    frontTexture: front.texture,
    backTexture: back.texture,
    cardPivot,
    cardMesh,
    haloRing,
    frontMaterial,
    backMaterial,
    rimMaterial,
    haloMaterial,
    currentParams: params,
  };
}
