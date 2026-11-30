import * as THREE from 'three';
import type { WebGLRendererLike } from '../types/sceneEngineTypes.js';

export interface DisposedResourceStats {
  readonly geometries: number;
  readonly materials: number;
  readonly textures: number;
  readonly renderTargets: number;
  readonly instancedMeshes: number;
}

export interface DisposeSceneResourcesOptions {
  readonly renderer?: WebGLRendererLike;
  readonly clearRoot?: boolean;
  readonly extraRenderTargets?: readonly THREE.WebGLRenderTarget[];
}

interface ResourceBuckets {
  readonly geometries: Set<THREE.BufferGeometry>;
  readonly materials: Set<THREE.Material>;
  readonly textures: Set<THREE.Texture>;
  readonly renderTargets: Set<THREE.WebGLRenderTarget>;
  readonly instancedMeshes: Set<THREE.InstancedMesh>;
}

function collectGpuValue(value: unknown, buckets: ResourceBuckets): void {
  if (value instanceof THREE.Texture) {
    buckets.textures.add(value);
    return;
  }
  if (value instanceof THREE.WebGLRenderTarget) {
    buckets.renderTargets.add(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      if (item instanceof THREE.Texture) buckets.textures.add(item);
      else if (item instanceof THREE.WebGLRenderTarget) buckets.renderTargets.add(item);
    }
  }
}

function collectNodeResources(node: THREE.Object3D, buckets: ResourceBuckets): void {
  if (node instanceof THREE.InstancedMesh) {
    buckets.instancedMeshes.add(node);
  }
  if (
    node instanceof THREE.Mesh ||
    node instanceof THREE.Points ||
    node instanceof THREE.Line ||
    node instanceof THREE.Sprite
  ) {
    if (node.geometry instanceof THREE.BufferGeometry) {
      buckets.geometries.add(node.geometry);
    }
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of materials) {
      if (material instanceof THREE.Material) buckets.materials.add(material);
    }
  }
  if (node instanceof THREE.Scene) {
    collectGpuValue(node.background, buckets);
    collectGpuValue(node.environment, buckets);
  }
}

function collectMaterialResources(material: THREE.Material, buckets: ResourceBuckets): void {
  for (const value of Object.values(material)) {
    collectGpuValue(value, buckets);
  }
  if (material instanceof THREE.ShaderMaterial) {
    for (const uniform of Object.values(material.uniforms)) {
      if (uniform && typeof uniform === 'object' && 'value' in uniform) {
        collectGpuValue(uniform.value, buckets);
      }
    }
  }
}

function isDisposableSceneSlot(value: unknown): boolean {
  return value instanceof THREE.Texture || value instanceof THREE.WebGLRenderTarget;
}

function clearSceneSlots(root: THREE.Object3D): void {
  root.clear();
  if (!(root instanceof THREE.Scene)) return;
  if (isDisposableSceneSlot(root.background)) root.background = null;
  if (isDisposableSceneSlot(root.environment)) root.environment = null;
}

// Giải phóng triệt để tài nguyên GPU chống trùng lặp bằng Set, ngăn rò rỉ VRAM khi đổi mẫu (NFR-2 / TC-055).
export function disposeSceneResources(
  root: THREE.Object3D,
  options?: DisposeSceneResourcesOptions,
): DisposedResourceStats {
  options?.renderer?.setAnimationLoop(null);

  const buckets: ResourceBuckets = {
    geometries: new Set<THREE.BufferGeometry>(),
    materials: new Set<THREE.Material>(),
    textures: new Set<THREE.Texture>(),
    renderTargets: new Set<THREE.WebGLRenderTarget>(),
    instancedMeshes: new Set<THREE.InstancedMesh>(),
  };

  root.traverse((node) => collectNodeResources(node, buckets));
  for (const material of buckets.materials) {
    collectMaterialResources(material, buckets);
  }
  for (const target of options?.extraRenderTargets ?? []) {
    buckets.renderTargets.add(target);
  }

  for (const mesh of buckets.instancedMeshes) mesh.dispose();
  for (const geometry of buckets.geometries) geometry.dispose();
  for (const texture of buckets.textures) texture.dispose();
  for (const target of buckets.renderTargets) target.dispose();
  for (const material of buckets.materials) material.dispose();

  if (options?.clearRoot) clearSceneSlots(root);
  options?.renderer?.renderLists?.dispose();

  return {
    geometries: buckets.geometries.size,
    materials: buckets.materials.size,
    textures: buckets.textures.size,
    renderTargets: buckets.renderTargets.size,
    instancedMeshes: buckets.instancedMeshes.size,
  };
}
