import * as THREE from 'three';
import { disposeThreeRenderer } from '../shared/disposeThreeScene.ts';
import { mergeDefinedParams, type PrototypeSceneController } from '../shared/sceneTypes.ts';
import {
  DEFAULT_TILT_CARD_PARAMS,
  TILT_CARD_CONTROLS,
  TILT_CARD_HERO_KEYFRAME,
  type TiltCardParams,
} from './tiltCardConfig.ts';
import { TILT_CARD_FRAGMENT_SHADER, TILT_CARD_VERTEX_SHADER } from './tiltCardShader.glsl.ts';

function paintTiltCardSurface(canvas: HTMLCanvasElement, params: TiltCardParams): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;

  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#141418');
  grad.addColorStop(0.55, '#0D0D10');
  grad.addColorStop(1, '#18181D');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Lưới kỹ thuật phòng thu mờ ở nền mặt thẻ
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
  ctx.lineWidth = 1;
  for (let x = 64; x < w; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 64; y < h; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Điểm phát sáng màu nhấn ở góc trên phải
  const glow = ctx.createRadialGradient(w * 0.82, h * 0.2, 16, w * 0.82, h * 0.2, w * 0.6);
  glow.addColorStop(0, `${params.accentColor}44`);
  glow.addColorStop(1, 'rgba(9, 9, 11, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // Nhãn trạng thái đầu thẻ
  ctx.fillStyle = params.accentColor;
  ctx.beginPath();
  ctx.arc(82, 98, 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#A1A1AA';
  ctx.font = '600 22px "JetBrains Mono Variable", "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText(params.roleTag.toUpperCase(), 106, 99);

  // Khối tiêu đề chính ngắt dòng tự động tối đa 3 dòng
  ctx.fillStyle = '#FAFAFA';
  ctx.font = '700 68px "Plus Jakarta Sans Variable", "Plus Jakarta Sans", sans-serif';
  ctx.textBaseline = 'top';
  drawWrappedHeadline(ctx, params.headline, 72, 220, w - 144, 80, 4);

  // Chân thẻ thông số kỹ thuật
  ctx.strokeStyle = '#27272A';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(72, h - 148);
  ctx.lineTo(w - 72, h - 148);
  ctx.stroke();

  ctx.fillStyle = '#A1A1AA';
  ctx.font = '500 22px "JetBrains Mono Variable", "JetBrains Mono", monospace';
  ctx.fillText('SCENE // 3D GLASS TILT', 72, h - 110);
  ctx.fillStyle = params.accentColor;
  ctx.fillText(`LUX ${params.lightIntensity.toFixed(2)}`, w - 210, h - 110);
}

function drawWrappedHeadline(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number,
): void {
  const words = text.trim().split(/\s+/).filter(Boolean);
  let line = '';
  let lineIndex = 0;

  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && line) {
      ctx.fillText(line, x, y + lineIndex * lineHeight);
      line = word;
      lineIndex += 1;
      if (lineIndex >= maxLines - 1) break;
    } else {
      line = candidate;
    }
  }
  if (line && lineIndex < maxLines) {
    ctx.fillText(line, x, y + lineIndex * lineHeight);
  }
}

export function createTiltCardScene(
  container: HTMLElement,
  initialParams?: Partial<TiltCardParams>,
): PrototypeSceneController<TiltCardParams> {
  let params: TiltCardParams = mergeDefinedParams(DEFAULT_TILT_CARD_PARAMS, initialParams);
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
  const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 50);
  camera.position.set(0, 0, 5.4);

  const cardSurface = document.createElement('canvas');
  cardSurface.width = 960;
  cardSurface.height = 1200;
  paintTiltCardSurface(cardSurface, params);
  const cardTexture = new THREE.CanvasTexture(cardSurface);
  cardTexture.colorSpace = THREE.SRGBColorSpace;
  cardTexture.anisotropy = 4;

  const cardGroup = new THREE.Group();
  const frontMaterial = new THREE.ShaderMaterial({
    vertexShader: TILT_CARD_VERTEX_SHADER,
    fragmentShader: TILT_CARD_FRAGMENT_SHADER,
    uniforms: {
      uCardTexture: { value: cardTexture },
      uAccentColor: { value: new THREE.Color(params.accentColor) },
      uLightIntensity: { value: params.lightIntensity },
      uTime: { value: TILT_CARD_HERO_KEYFRAME.elapsedSec },
    },
  });
  const frontMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.875), frontMaterial);
  frontMesh.position.z = 0.045;
  cardGroup.add(frontMesh);

  const chassisMaterial = new THREE.MeshStandardMaterial({
    color: '#18181B',
    metalness: 0.78,
    roughness: 0.25,
  });
  const chassisMesh = new THREE.Mesh(new THREE.BoxGeometry(2.36, 2.935, 0.08), chassisMaterial);
  cardGroup.add(chassisMesh);

  const backRing = new THREE.Mesh(
    new THREE.RingGeometry(1.45, 1.48, 64),
    new THREE.MeshBasicMaterial({ color: params.accentColor, transparent: true, opacity: 0.35 }),
  );
  backRing.position.z = -0.35;
  scene.add(backRing);
  scene.add(cardGroup);

  const keyLight = new THREE.DirectionalLight('#FFFFFF', 2.4);
  keyLight.position.set(2.5, 3.2, 4.0);
  scene.add(keyLight);
  const accentLight = new THREE.PointLight(params.accentColor, 4.0, 10);
  accentLight.position.set(-2.2, -1.6, 2.6);
  scene.add(accentLight);
  scene.add(new THREE.AmbientLight('#FFFFFF', 0.45));

  const timer = new THREE.Timer();
  timer.connect(document);

  const renderFrame = (elapsed: number, pitch: number, yaw: number, roll: number) => {
    frontMaterial.uniforms.uTime!.value = elapsed;
    cardGroup.rotation.set(pitch, yaw, roll);
    backRing.rotation.z = elapsed * 0.12;
    renderer.render(scene, camera);
  };

  renderer.setAnimationLoop(() => {
    timer.update();
    const elapsed = timer.getElapsed();
    if (reducedMotion) {
      renderFrame(
        TILT_CARD_HERO_KEYFRAME.elapsedSec,
        TILT_CARD_HERO_KEYFRAME.pitchRad,
        TILT_CARD_HERO_KEYFRAME.yawRad,
        TILT_CARD_HERO_KEYFRAME.rollRad,
      );
      return;
    }
    pointerCurrent.x += (pointerTarget.x - pointerCurrent.x) * 0.08;
    pointerCurrent.y += (pointerTarget.y - pointerCurrent.y) * 0.08;
    const depth = params.tiltDepth;
    const idleYaw = Math.sin(elapsed * 0.9) * 0.11 * depth;
    const idlePitch = Math.cos(elapsed * 0.7) * 0.06 * depth;
    const pitch = idlePitch - pointerCurrent.y * 0.28 * depth;
    const yaw = idleYaw + pointerCurrent.x * 0.34 * depth;
    renderFrame(elapsed, pitch, yaw, -pointerCurrent.x * 0.04 * depth);
  });

  return {
    id: 'tilt-card',
    title: '3D Glass Tilt Card',
    tier: 'free',
    controls: TILT_CARD_CONTROLS,
    defaultParams: DEFAULT_TILT_CARD_PARAMS,
    heroKeyframe: TILT_CARD_HERO_KEYFRAME,
    getParams: () => ({ ...params }),
    updateParams(patch) {
      params = mergeDefinedParams(params, patch);
      paintTiltCardSurface(cardSurface, params);
      cardTexture.needsUpdate = true;
      frontMaterial.uniforms.uAccentColor!.value = new THREE.Color(params.accentColor);
      frontMaterial.uniforms.uLightIntensity!.value = params.lightIntensity;
      accentLight.color.set(params.accentColor);
      (backRing.material as THREE.MeshBasicMaterial).color.set(params.accentColor);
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
        TILT_CARD_HERO_KEYFRAME.elapsedSec,
        TILT_CARD_HERO_KEYFRAME.pitchRad,
        TILT_CARD_HERO_KEYFRAME.yawRad,
        TILT_CARD_HERO_KEYFRAME.rollRad,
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
