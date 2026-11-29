import * as THREE from 'three';
import { disposeThreeRenderer } from '../shared/disposeThreeScene.ts';
import { mergeDefinedParams, type PrototypeSceneController } from '../shared/sceneTypes.ts';
import {
  DEFAULT_GLITCH_TYPE_PARAMS,
  GLITCH_TYPE_CONTROLS,
  GLITCH_TYPE_HERO_KEYFRAME,
  type GlitchTypeParams,
} from './glitchTypeConfig.ts';
import { GLITCH_TYPE_FRAGMENT_SHADER, GLITCH_TYPE_VERTEX_SHADER } from './glitchTypeShader.glsl.ts';

function paintGlitchCanvas(canvas: HTMLCanvasElement, params: GlitchTypeParams): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;

  ctx.fillStyle = '#09090B';
  ctx.fillRect(0, 0, w, h);

  // Vệt sáng nền nhẹ theo màu chủ đạo giúp chữ nổi khối trên nền tối
  const halo = ctx.createRadialGradient(w * 0.5, h * 0.48, 30, w * 0.5, h * 0.48, w * 0.62);
  halo.addColorStop(0, `${params.accentColor}26`);
  halo.addColorStop(1, 'rgba(9, 9, 11, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);

  // Khung thước đo phòng thu phía trên và dưới
  ctx.strokeStyle = '#3F3F46';
  ctx.lineWidth = 2;
  ctx.strokeRect(56, 56, w - 112, h - 112);

  ctx.fillStyle = params.accentColor;
  ctx.fillRect(88, 96, 34, 8);
  ctx.fillStyle = '#A1A1AA';
  ctx.font = '600 24px "JetBrains Mono Variable", "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText(params.monoTag.toUpperCase(), 142, 100);

  // Chữ hiển thị lớn căn trái chuẩn Precision Studio
  ctx.fillStyle = '#FAFAFA';
  ctx.font = '800 112px "Plus Jakarta Sans Variable", "Plus Jakarta Sans", sans-serif';
  ctx.textBaseline = 'top';
  drawKineticLines(ctx, params.statement.toUpperCase(), 88, 300, w - 176, 128);

  // Đường thước nhịp ngang cân bằng bố cục 4:5
  ctx.fillStyle = params.accentColor;
  ctx.fillRect(88, 860, 140, 4);
  ctx.fillStyle = '#27272A';
  ctx.fillRect(244, 860, w - 332, 2);

  ctx.fillStyle = '#A1A1AA';
  ctx.font = '500 22px "JetBrains Mono Variable", "JetBrains Mono", monospace';
  ctx.fillText('GLITCH.SHADER // 1080×1350', 88, h - 130);
}

function drawKineticLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
): void {
  const words = text.trim().split(/\s+/).filter(Boolean);
  let line = '';
  let row = 0;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, y + row * lineHeight);
      line = word;
      row += 1;
      if (row >= 4) break;
    } else {
      line = test;
    }
  }
  if (line && row < 5) {
    ctx.fillText(line, x, y + row * lineHeight);
  }
}

export function createGlitchTypeScene(
  container: HTMLElement,
  initialParams?: Partial<GlitchTypeParams>,
): PrototypeSceneController<GlitchTypeParams> {
  let params: GlitchTypeParams = mergeDefinedParams(DEFAULT_GLITCH_TYPE_PARAMS, initialParams);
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
  camera.position.set(0, 0, 4.9);

  const textCanvas = document.createElement('canvas');
  textCanvas.width = 1024;
  textCanvas.height = 1280;
  paintGlitchCanvas(textCanvas, params);
  const textTexture = new THREE.CanvasTexture(textCanvas);
  textTexture.colorSpace = THREE.SRGBColorSpace;

  const material = new THREE.ShaderMaterial({
    vertexShader: GLITCH_TYPE_VERTEX_SHADER,
    fragmentShader: GLITCH_TYPE_FRAGMENT_SHADER,
    uniforms: {
      uTextTexture: { value: textTexture },
      uAccentColor: { value: new THREE.Color(params.accentColor) },
      uGlitchIntensity: { value: params.glitchIntensity },
      uWaveSpeed: { value: params.waveSpeed },
      uTime: { value: GLITCH_TYPE_HERO_KEYFRAME.elapsedSec },
      uPointer: { value: new THREE.Vector2(0, 0) },
    },
  });

  const plane = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 3.0), material);
  scene.add(plane);

  const timer = new THREE.Timer();
  timer.connect(document);

  const renderFrame = (elapsed: number, pitch: number, yaw: number) => {
    material.uniforms.uTime!.value = elapsed;
    material.uniforms.uPointer!.value.set(pointerCurrent.x, pointerCurrent.y);
    plane.rotation.set(pitch, yaw, 0);
    renderer.render(scene, camera);
  };

  renderer.setAnimationLoop(() => {
    timer.update();
    if (reducedMotion) {
      renderFrame(
        GLITCH_TYPE_HERO_KEYFRAME.elapsedSec,
        GLITCH_TYPE_HERO_KEYFRAME.pitchRad,
        GLITCH_TYPE_HERO_KEYFRAME.yawRad,
      );
      return;
    }
    pointerCurrent.x += (pointerTarget.x - pointerCurrent.x) * 0.1;
    pointerCurrent.y += (pointerTarget.y - pointerCurrent.y) * 0.1;
    renderFrame(timer.getElapsed(), -pointerCurrent.y * 0.12, pointerCurrent.x * 0.15);
  });

  return {
    id: 'glitch-type',
    title: 'Glitch Kinetic Type',
    tier: 'free',
    controls: GLITCH_TYPE_CONTROLS,
    defaultParams: DEFAULT_GLITCH_TYPE_PARAMS,
    heroKeyframe: GLITCH_TYPE_HERO_KEYFRAME,
    getParams: () => ({ ...params }),
    updateParams(patch) {
      params = mergeDefinedParams(params, patch);
      paintGlitchCanvas(textCanvas, params);
      textTexture.needsUpdate = true;
      material.uniforms.uAccentColor!.value = new THREE.Color(params.accentColor);
      material.uniforms.uGlitchIntensity!.value = params.glitchIntensity;
      material.uniforms.uWaveSpeed!.value = params.waveSpeed;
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
        GLITCH_TYPE_HERO_KEYFRAME.elapsedSec,
        GLITCH_TYPE_HERO_KEYFRAME.pitchRad,
        GLITCH_TYPE_HERO_KEYFRAME.yawRad,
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
