import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { WebGLRendererLike } from '../types/sceneEngineTypes.js';
import { disposeSceneResources } from './disposeSceneResources.js';

function createRendererSpy() {
  const renderListsDispose = vi.fn();
  const renderer: WebGLRendererLike = {
    domElement: {
      width: 320,
      height: 240,
      getContext: () => null,
    },
    setPixelRatio: vi.fn(),
    getPixelRatio: vi.fn(() => 1),
    setSize: vi.fn(),
    setAnimationLoop: vi.fn(),
    render: vi.fn(),
    dispose: vi.fn(),
    forceContextLoss: vi.fn(),
    renderLists: { dispose: renderListsDispose },
  };
  return { renderer, renderListsDispose };
}

describe('disposeSceneResources (NFR-2 / TC-055)', () => {
  it('chống trùng lặp bằng Set khi nhiều Mesh dùng chung geometry, material và texture', () => {
    const root = new THREE.Group();
    const sharedGeo = new THREE.BoxGeometry(1, 1, 1);
    const sharedTex = new THREE.Texture();
    const sharedMat = new THREE.MeshStandardMaterial({ map: sharedTex, roughnessMap: sharedTex });
    const uniqueMat = new THREE.MeshBasicMaterial({ map: sharedTex });

    const geoDispose = vi.spyOn(sharedGeo, 'dispose');
    const texDispose = vi.spyOn(sharedTex, 'dispose');
    const sharedMatDispose = vi.spyOn(sharedMat, 'dispose');
    const uniqueMatDispose = vi.spyOn(uniqueMat, 'dispose');

    root.add(new THREE.Mesh(sharedGeo, sharedMat));
    root.add(new THREE.Mesh(sharedGeo, sharedMat));
    root.add(new THREE.Mesh(sharedGeo, uniqueMat));

    const stats = disposeSceneResources(root);

    expect(stats).toEqual({
      geometries: 1,
      materials: 2,
      textures: 1,
      renderTargets: 0,
      instancedMeshes: 0,
    });
    expect(geoDispose).toHaveBeenCalledTimes(1);
    expect(texDispose).toHaveBeenCalledTimes(1);
    expect(sharedMatDispose).toHaveBeenCalledTimes(1);
    expect(uniqueMatDispose).toHaveBeenCalledTimes(1);
  });

  it('giải phóng Sprite, InstancedMesh, mảng material, ShaderMaterial uniforms đơn/mảng và Scene background/environment', () => {
    const scene = new THREE.Scene();

    const spriteTex = new THREE.Texture();
    const spriteMat = new THREE.SpriteMaterial({ map: spriteTex });
    const sprite = new THREE.Sprite(spriteMat);
    const spriteGeoDispose = vi.spyOn(sprite.geometry, 'dispose');
    const spriteMatDispose = vi.spyOn(spriteMat, 'dispose');
    const spriteTexDispose = vi.spyOn(spriteTex, 'dispose');
    scene.add(sprite);

    const instGeo = new THREE.PlaneGeometry(1, 1);
    const instMat = new THREE.MeshBasicMaterial();
    const instanced = new THREE.InstancedMesh(instGeo, instMat, 4);
    const instDispose = vi.spyOn(instanced, 'dispose');
    const instGeoDispose = vi.spyOn(instGeo, 'dispose');
    const instMatDispose = vi.spyOn(instMat, 'dispose');
    scene.add(instanced);

    const singleTex = new THREE.Texture();
    const arrTexA = new THREE.Texture();
    const arrTexB = new THREE.Texture();
    const singleRt = new THREE.WebGLRenderTarget(64, 64);
    const arrRt = new THREE.WebGLRenderTarget(64, 64);
    const shaderMat = new THREE.ShaderMaterial({
      uniforms: {
        uMain: { value: singleTex },
        uPalette: { value: [arrTexA, arrTexB, singleTex] },
        uPass: { value: singleRt },
        uTargets: { value: [arrRt, singleRt] },
        uScalar: { value: 42 },
      },
    });
    const extraMat = new THREE.MeshStandardMaterial({ alphaMap: arrTexA });
    const multiGeo = new THREE.BufferGeometry();
    scene.add(new THREE.Mesh(multiGeo, [shaderMat, extraMat]));

    const bgRt = new THREE.WebGLRenderTarget(32, 32);
    const envTex = new THREE.Texture();
    scene.background = bgRt as unknown as THREE.Texture;
    scene.environment = envTex;

    const singleTexDispose = vi.spyOn(singleTex, 'dispose');
    const arrTexADispose = vi.spyOn(arrTexA, 'dispose');
    const arrTexBDispose = vi.spyOn(arrTexB, 'dispose');
    const singleRtDispose = vi.spyOn(singleRt, 'dispose');
    const arrRtDispose = vi.spyOn(arrRt, 'dispose');
    const bgRtDispose = vi.spyOn(bgRt, 'dispose');
    const envTexDispose = vi.spyOn(envTex, 'dispose');

    const stats = disposeSceneResources(scene);

    expect(stats).toEqual({
      geometries: 3,
      materials: 4,
      textures: 5,
      renderTargets: 3,
      instancedMeshes: 1,
    });
    expect(spriteGeoDispose).toHaveBeenCalledTimes(1);
    expect(spriteMatDispose).toHaveBeenCalledTimes(1);
    expect(spriteTexDispose).toHaveBeenCalledTimes(1);
    expect(instDispose).toHaveBeenCalledTimes(1);
    expect(instGeoDispose).toHaveBeenCalledTimes(1);
    expect(instMatDispose).toHaveBeenCalledTimes(1);
    expect(singleTexDispose).toHaveBeenCalledTimes(1);
    expect(arrTexADispose).toHaveBeenCalledTimes(1);
    expect(arrTexBDispose).toHaveBeenCalledTimes(1);
    expect(singleRtDispose).toHaveBeenCalledTimes(1);
    expect(arrRtDispose).toHaveBeenCalledTimes(1);
    expect(bgRtDispose).toHaveBeenCalledTimes(1);
    expect(envTexDispose).toHaveBeenCalledTimes(1);
  });

  it('gọi setAnimationLoop(null) trước khi dọn, chống trùng extraRenderTargets, clearRoot và gọi renderLists.dispose() sau cùng', () => {
    const scene = new THREE.Scene();
    const bgTex = new THREE.Texture();
    const sharedRt = new THREE.WebGLRenderTarget(32, 32);
    const extraRt = new THREE.WebGLRenderTarget(32, 32);
    const meshGeo = new THREE.BoxGeometry(1, 1, 1);
    const shaderMat = new THREE.ShaderMaterial({
      uniforms: { uBuffer: { value: sharedRt } },
    });
    scene.background = bgTex;
    scene.add(new THREE.Mesh(meshGeo, shaderMat));

    const { renderer, renderListsDispose } = createRendererSpy();
    const setLoopSpy = renderer.setAnimationLoop as ReturnType<typeof vi.fn>;
    const geoDispose = vi.spyOn(meshGeo, 'dispose');
    const matDispose = vi.spyOn(shaderMat, 'dispose');
    const sharedRtDispose = vi.spyOn(sharedRt, 'dispose');
    const extraRtDispose = vi.spyOn(extraRt, 'dispose');

    const stats = disposeSceneResources(scene, {
      renderer,
      clearRoot: true,
      extraRenderTargets: [sharedRt, extraRt, extraRt],
    });

    expect(stats).toEqual({
      geometries: 1,
      materials: 1,
      textures: 1,
      renderTargets: 2,
      instancedMeshes: 0,
    });
    expect(setLoopSpy).toHaveBeenCalledWith(null);
    expect(sharedRtDispose).toHaveBeenCalledTimes(1);
    expect(extraRtDispose).toHaveBeenCalledTimes(1);
    expect(scene.children).toHaveLength(0);
    expect(scene.background).toBeNull();
    expect(renderListsDispose).toHaveBeenCalledTimes(1);

    const loopOrder = setLoopSpy.mock.invocationCallOrder[0]!;
    const geoOrder = geoDispose.mock.invocationCallOrder[0]!;
    const matOrder = matDispose.mock.invocationCallOrder[0]!;
    const renderListsOrder = renderListsDispose.mock.invocationCallOrder[0]!;

    expect(loopOrder).toBeLessThan(geoOrder);
    expect(geoOrder).toBeLessThan(renderListsOrder);
    expect(matOrder).toBeLessThan(renderListsOrder);
  });
});
