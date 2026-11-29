import type * as THREE from 'three';
import type { WebGLRendererLike } from '../types/sceneEngineTypes.js';
import { disposeSceneResources } from './disposeSceneResources.js';

// Giải phóng toàn bộ geometry, material và texture trên cây Scene để tránh rò rỉ VRAM (NFR-2).
export function disposeObjectSubtree(root: THREE.Object3D): void {
  disposeSceneResources(root);
}

// Dừng vòng lặp render và thu hồi tài nguyên WebGLRenderer đúng chuẩn r186.
export function disposeThreeRenderer(
  renderer: WebGLRendererLike,
  scene: THREE.Scene,
  releaseContext = false,
): void {
  disposeSceneResources(scene, { renderer, clearRoot: true });
  renderer.dispose();
  if (releaseContext) {
    renderer.forceContextLoss();
  }
}
