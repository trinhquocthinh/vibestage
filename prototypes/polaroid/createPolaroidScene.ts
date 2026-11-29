import * as THREE from 'three';
import { disposeThreeRenderer } from '../shared/disposeThreeScene.ts';
import { mergeDefinedParams, type PrototypeSceneController } from '../shared/sceneTypes.ts';
import {
  DEFAULT_POLAROID_PARAMS,
  POLAROID_CONTROLS,
  POLAROID_HERO_KEYFRAME,
  type PolaroidParams,
} from './polaroidConfig.ts';
import { POLAROID_FRAGMENT_SHADER, POLAROID_VERTEX_SHADER } from './polaroidShader.glsl.ts';

function paintProceduralArtwork(canvas: HTMLCanvasElement, params: PolaroidParams): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;

  const sky = ctx.createLinearGradient(0, 0, w, h);
  sky.addColorStop(0, '#13131A');
  sky.addColorStop(0.55, '#1D1A21');
  sky.addColorStop(1, '#0C0C10');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Vòng ánh sáng mặt trời nhân tạo tự sinh 100% (sạch bản quyền BR-004)
  const orb = ctx.createRadialGradient(w * 0.54, h * 0.44, 18, w * 0.54, h * 0.44, w * 0.42);
  orb.addColorStop(0, '#FAFAFA');
  orb.addColorStop(0.28, params.filmTint);
  orb.addColorStop(1, 'rgba(19, 19, 26, 0)');
  ctx.fillStyle = orb;
  ctx.fillRect(0, 0, w, h);

  // Đường chân trời kiến trúc tối giản
  ctx.fillStyle = '#09090B';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.72);
  ctx.lineTo(w * 0.34, h * 0.56);
  ctx.lineTo(w * 0.62, h * 0.65);
  ctx.lineTo(w, h * 0.52);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(250, 250, 250, 0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w * 0.14, h * 0.84);
  ctx.lineTo(w * 0.86, h * 0.84);
  ctx.stroke();
}

function paintPaperMargin(canvas: HTMLCanvasElement, params: PolaroidParams): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;

  ctx.fillStyle = '#F4F4F0';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#09090B';
  ctx.font = '600 32px "Plus Jakarta Sans Variable", "Plus Jakarta Sans", sans-serif';
  ctx.textBaseline = 'top';
  ctx.fillText(params.caption.slice(0, 44), 36, 26, w - 72);

  ctx.fillStyle = '#52525B';
  ctx.font = '500 20px "JetBrains Mono Variable", "JetBrains Mono", monospace';
  ctx.fillText(params.dateStamp.toUpperCase(), 36, 84);

  ctx.fillStyle = params.filmTint;
  ctx.beginPath();
  ctx.arc(w - 46, 94, 7, 0, Math.PI * 2);
  ctx.fill();
}

export function createPolaroidScene(
  container: HTMLElement,
  initialParams?: Partial<PolaroidParams>,
): PrototypeSceneController<PolaroidParams> {
  let params: PolaroidParams = mergeDefinedParams(DEFAULT_POLAROID_PARAMS, initialParams);
  let pointerTarget = { x: 0, y: 0 };
  let pointerCurrent = { x: 0, y: 0 };
  let reducedMotion = false;

  const width = Math.max(300, container.clientWidth);
  const height = Math.max(300, container.clientHeight);
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height, false);
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#09090B');
  const camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 50);
  camera.position.set(0, 0, 5.2);

  const photoCanvas = document.createElement('canvas');
  photoCanvas.width = 800;
  photoCanvas.height = 800;
  paintProceduralArtwork(photoCanvas, params);
  const photoTexture = new THREE.CanvasTexture(photoCanvas);
  photoTexture.colorSpace = THREE.SRGBColorSpace;

  const marginCanvas = document.createElement('canvas');
  marginCanvas.width = 800;
  marginCanvas.height = 140;
  paintPaperMargin(marginCanvas, params);
  const marginTexture = new THREE.CanvasTexture(marginCanvas);
  marginTexture.colorSpace = THREE.SRGBColorSpace;

  const polaroidGroup = new THREE.Group();
  const paperMesh = new THREE.Mesh(
    new THREE.BoxGeometry(2.26, 2.74, 0.05),
    new THREE.MeshStandardMaterial({ color: '#F4F4F0', roughness: 0.72, metalness: 0.02 }),
  );
  polaroidGroup.add(paperMesh);

  const photoMaterial = new THREE.ShaderMaterial({
    vertexShader: POLAROID_VERTEX_SHADER,
    fragmentShader: POLAROID_FRAGMENT_SHADER,
    uniforms: {
      uPhotoTexture: { value: photoTexture },
      uToneTint: { value: new THREE.Color(params.filmTint) },
      uGrainAndWarmth: { value: params.grainAndWarmth },
      uTime: { value: POLAROID_HERO_KEYFRAME.elapsedSec },
    },
  });
  const photoMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.96, 1.96), photoMaterial);
  photoMesh.position.set(0, 0.24, 0.028);
  polaroidGroup.add(photoMesh);

  const marginMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2.14, 0.42),
    new THREE.MeshStandardMaterial({ map: marginTexture, roughness: 0.72, metalness: 0.02 }),
  );
  marginMesh.position.set(0, -1.04, 0.028);
  polaroidGroup.add(marginMesh);

  scene.add(polaroidGroup);
  const keyLight = new THREE.DirectionalLight('#FFFFFF', 1.85);
  keyLight.position.set(2.2, 2.6, 4.0);
  scene.add(keyLight);
  scene.add(new THREE.AmbientLight('#FFFFFF', 0.65));

  const timer = new THREE.Timer();
  timer.connect(document);

  const renderFrame = (elapsed: number, pitch: number, yaw: number, roll: number) => {
    photoMaterial.uniforms.uTime!.value = elapsed;
    polaroidGroup.rotation.set(pitch, yaw, roll);
    renderer.render(scene, camera);
  };

  renderer.setAnimationLoop(() => {
    timer.update();
    const elapsed = timer.getElapsed();
    if (reducedMotion) {
      renderFrame(
        POLAROID_HERO_KEYFRAME.elapsedSec,
        POLAROID_HERO_KEYFRAME.pitchRad,
        POLAROID_HERO_KEYFRAME.yawRad,
        POLAROID_HERO_KEYFRAME.rollRad,
      );
      return;
    }
    pointerCurrent.x += (pointerTarget.x - pointerCurrent.x) * 0.08;
    pointerCurrent.y += (pointerTarget.y - pointerCurrent.y) * 0.08;
    const tilt = params.floatTilt;
    const idleRoll = POLAROID_HERO_KEYFRAME.rollRad + Math.sin(elapsed * 0.8) * 0.03 * tilt;
    const pitch = -0.05 - pointerCurrent.y * 0.22 * tilt;
    const yaw = 0.08 + pointerCurrent.x * 0.28 * tilt;
    renderFrame(elapsed, pitch, yaw, idleRoll);
  });

  return {
    id: 'polaroid',
    title: 'Polaroid Retro Film',
    tier: 'free',
    controls: POLAROID_CONTROLS,
    defaultParams: DEFAULT_POLAROID_PARAMS,
    heroKeyframe: POLAROID_HERO_KEYFRAME,
    getParams: () => ({ ...params }),
    updateParams(patch) {
      params = mergeDefinedParams(params, patch);
      paintProceduralArtwork(photoCanvas, params);
      paintPaperMargin(marginCanvas, params);
      photoTexture.needsUpdate = true;
      marginTexture.needsUpdate = true;
      photoMaterial.uniforms.uToneTint!.value = new THREE.Color(params.filmTint);
      photoMaterial.uniforms.uGrainAndWarmth!.value = params.grainAndWarmth;
    },
    setPointerTilt(nx, ny) {
      pointerTarget = { x: Math.max(-1, Math.min(1, nx)), y: Math.max(-1, Math.min(1, ny)) };
    },
    setReducedMotion(reduced) {
      reducedMotion = reduced;
    },
    resize(nextWidth, nextHeight) {
      if (nextWidth < 1 || nextHeight < 1) return;
      camera.aspect = nextWidth / nextHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(nextWidth, nextHeight, false);
    },
    renderAtHeroKeyframe(targetWidth, targetHeight) {
      const prevW = renderer.domElement.width;
      const prevH = renderer.domElement.height;
      const prevDpr = renderer.getPixelRatio();
      renderer.setPixelRatio(1);
      camera.aspect = targetWidth / targetHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(targetWidth, targetHeight, false);
      renderFrame(
        POLAROID_HERO_KEYFRAME.elapsedSec,
        POLAROID_HERO_KEYFRAME.pitchRad,
        POLAROID_HERO_KEYFRAME.yawRad,
        POLAROID_HERO_KEYFRAME.rollRad,
      );
      const snapshot = document.createElement('canvas');
      snapshot.width = targetWidth;
      snapshot.height = targetHeight;
      snapshot.getContext('2d')?.drawImage(renderer.domElement, 0, 0, targetWidth, targetHeight);
      renderer.setPixelRatio(prevDpr);
      const restoreW = Math.max(1, Math.round(prevW / prevDpr));
      const restoreH = Math.max(1, Math.round(prevH / prevDpr));
      camera.aspect = restoreW / restoreH;
      camera.updateProjectionMatrix();
      renderer.setSize(restoreW, restoreH, false);
      return snapshot;
    },
    dispose() {
      timer.dispose();
      disposeThreeRenderer(renderer, scene, true);
      renderer.domElement.remove();
    },
  };
}
