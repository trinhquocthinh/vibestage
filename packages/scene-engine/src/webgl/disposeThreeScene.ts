import * as THREE from 'three';
import type { WebGLRendererLike } from '../types/sceneEngineTypes.js';

function disposeMaterialTextures(material: THREE.Material): void {
  for (const value of Object.values(material)) {
    if (value instanceof THREE.Texture) {
      value.dispose();
    }
  }
  if (material instanceof THREE.ShaderMaterial) {
    for (const uniform of Object.values(material.uniforms)) {
      if (uniform.value instanceof THREE.Texture) {
        uniform.value.dispose();
      }
    }
  }
}

// Giải phóng toàn bộ geometry, material và texture trên cây Scene để tránh rò rỉ VRAM (NFR-2).
export function disposeObjectSubtree(root: THREE.Object3D): void {
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh || node instanceof THREE.Points || node instanceof THREE.Line)) {
      return;
    }
    node.geometry.dispose();
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of materials) {
      disposeMaterialTextures(material);
      material.dispose();
    }
  });
}

// Dừng vòng lặp render và thu hồi tài nguyên WebGLRenderer đúng chuẩn r186.
export function disposeThreeRenderer(
  renderer: WebGLRendererLike,
  scene: THREE.Scene,
  releaseContext = false,
): void {
  renderer.setAnimationLoop(null);
  disposeObjectSubtree(scene);
  scene.clear();
  renderer.dispose();
  if (releaseContext) {
    renderer.forceContextLoss();
  }
}
