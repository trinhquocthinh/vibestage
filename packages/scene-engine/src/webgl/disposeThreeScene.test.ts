import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { WebGLRendererLike } from '../types/sceneEngineTypes.js';
import { disposeObjectSubtree, disposeThreeRenderer } from './disposeThreeScene.js';

describe('disposeThreeScene', () => {
  it('giải phóng toàn bộ geometry, material đơn/mảng và texture trên thuộc tính lẫn ShaderMaterial.uniforms', () => {
    const root = new THREE.Group();

    const stdGeo = new THREE.BoxGeometry(1, 1, 1);
    const stdMap = new THREE.Texture();
    const stdMat = new THREE.MeshStandardMaterial({ map: stdMap });
    const stdGeoDispose = vi.spyOn(stdGeo, 'dispose');
    const stdMapDispose = vi.spyOn(stdMap, 'dispose');
    const stdMatDispose = vi.spyOn(stdMat, 'dispose');
    root.add(new THREE.Mesh(stdGeo, stdMat));

    const shaderGeo = new THREE.PlaneGeometry(1, 1);
    const uniformTex = new THREE.Texture();
    const shaderMat = new THREE.ShaderMaterial({
      uniforms: {
        uCardTexture: { value: uniformTex },
        uTime: { value: 1.5 },
      },
    });
    const extraMat = new THREE.MeshBasicMaterial();
    const shaderGeoDispose = vi.spyOn(shaderGeo, 'dispose');
    const uniformTexDispose = vi.spyOn(uniformTex, 'dispose');
    const shaderMatDispose = vi.spyOn(shaderMat, 'dispose');
    const extraMatDispose = vi.spyOn(extraMat, 'dispose');
    root.add(new THREE.Mesh(shaderGeo, [shaderMat, extraMat]));

    const lineGeo = new THREE.BufferGeometry();
    const lineMat = new THREE.LineBasicMaterial();
    const lineGeoDispose = vi.spyOn(lineGeo, 'dispose');
    const lineMatDispose = vi.spyOn(lineMat, 'dispose');
    root.add(new THREE.Line(lineGeo, lineMat));

    root.add(new THREE.AmbientLight('#ffffff', 1));

    disposeObjectSubtree(root);

    expect(stdGeoDispose).toHaveBeenCalledTimes(1);
    expect(stdMapDispose).toHaveBeenCalledTimes(1);
    expect(stdMatDispose).toHaveBeenCalledTimes(1);
    expect(shaderGeoDispose).toHaveBeenCalledTimes(1);
    expect(uniformTexDispose).toHaveBeenCalledTimes(1);
    expect(shaderMatDispose).toHaveBeenCalledTimes(1);
    expect(extraMatDispose).toHaveBeenCalledTimes(1);
    expect(lineGeoDispose).toHaveBeenCalledTimes(1);
    expect(lineMatDispose).toHaveBeenCalledTimes(1);
  });

  it('dừng animation loop, dọn scene, dispose renderer và chỉ gọi forceContextLoss khi releaseContext = true', () => {
    const createRendererStub = (): WebGLRendererLike => ({
      domElement: {
        width: 300,
        height: 300,
        getContext: () => null,
      },
      setPixelRatio: vi.fn(),
      getPixelRatio: vi.fn(() => 1),
      setSize: vi.fn(),
      setAnimationLoop: vi.fn(),
      render: vi.fn(),
      dispose: vi.fn(),
      forceContextLoss: vi.fn(),
    });

    const sceneA = new THREE.Scene();
    sceneA.add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial()));
    const rendererA = createRendererStub();

    disposeThreeRenderer(rendererA, sceneA);
    expect(rendererA.setAnimationLoop).toHaveBeenCalledWith(null);
    expect(sceneA.children).toHaveLength(0);
    expect(rendererA.dispose).toHaveBeenCalledTimes(1);
    expect(rendererA.forceContextLoss).not.toHaveBeenCalled();

    const sceneB = new THREE.Scene();
    sceneB.add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial()));
    const rendererB = createRendererStub();

    disposeThreeRenderer(rendererB, sceneB, true);
    expect(rendererB.setAnimationLoop).toHaveBeenCalledWith(null);
    expect(sceneB.children).toHaveLength(0);
    expect(rendererB.dispose).toHaveBeenCalledTimes(1);
    expect(rendererB.forceContextLoss).toHaveBeenCalledTimes(1);
  });
});
