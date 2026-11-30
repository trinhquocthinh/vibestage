import * as THREE from 'three';
import type { WebGLRendererLike } from '../types/sceneEngineTypes.js';

// Giới hạn cứng tối đa 1 WebGL context hoạt động đồng thời trên mỗi màn hình (NFR-2 / TR-1).
export const MAX_ACTIVE_WEBGL_CONTEXTS = 1 as const;

export type WebGLEvictionReason = 'preempted' | 'released' | 'context_lost' | 'manager_disposed';

export interface WebGLContextLostEvent {
  readonly leaseId: string | null;
  readonly presetId: string | null;
  readonly posterFallbackUrl: string | null;
}

export interface WebGLContextMetrics {
  readonly activeContextCount: number;
  readonly totalAcquisitions: number;
  readonly totalEvictions: number;
  readonly totalContextLosses: number;
}

export interface WebGLMountContext {
  readonly renderer: WebGLRendererLike;
  readonly leaseId: string;
  readonly presetId: string;
}

export interface WebGLAcquireOptions<TController extends { dispose(): void }> {
  readonly presetId: string;
  readonly posterFallbackUrl?: string | null;
  readonly mount: (context: WebGLMountContext) => TController;
  readonly onEvicted?: (reason: WebGLEvictionReason) => void;
  readonly onContextLost?: (event: WebGLContextLostEvent) => void;
}

export interface WebGLLease<TController extends { dispose(): void }> {
  readonly leaseId: string;
  readonly presetId: string;
  readonly controller: TController;
  isActive(): boolean;
  release(): void;
}

export interface WebGLContextManagerOptions {
  readonly createRenderer?: () => WebGLRendererLike;
  readonly onContextLost?: (event: WebGLContextLostEvent) => void;
}

export interface WebGLContextManager {
  acquire<TController extends { dispose(): void }>(
    options: WebGLAcquireOptions<TController>,
  ): WebGLLease<TController>;
  releaseCurrent(): void;
  getMetrics(): WebGLContextMetrics;
  dispose(): void;
}

interface ActiveLeaseRecord {
  readonly leaseId: string;
  readonly presetId: string;
  readonly posterFallbackUrl: string | null;
  readonly controller: { dispose(): void };
  readonly onEvicted: ((reason: WebGLEvictionReason) => void) | undefined;
  readonly onContextLost: ((event: WebGLContextLostEvent) => void) | undefined;
}

interface ManagerState {
  sharedRenderer: WebGLRendererLike | null;
  detachContextLost: (() => void) | null;
  activeLease: ActiveLeaseRecord | null;
  leaseSeq: number;
  totalAcquisitions: number;
  totalEvictions: number;
  totalContextLosses: number;
}

function createDefaultSharedRenderer(): WebGLRendererLike {
  return new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  });
}

function resetRendererSurface(renderer: WebGLRendererLike | null): void {
  if (!renderer) return;
  renderer.setAnimationLoop(null);
  renderer.renderLists?.dispose();
  renderer.domElement.remove?.();
}

function evictActiveLease(state: ManagerState, reason: WebGLEvictionReason): void {
  const lease = state.activeLease;
  if (!lease) return;
  state.activeLease = null;
  state.totalEvictions += 1;
  try {
    lease.controller.dispose();
  } finally {
    resetRendererSurface(state.sharedRenderer);
    lease.onEvicted?.(reason);
  }
}

function handleContextLostEvent(
  state: ManagerState,
  deadRenderer: WebGLRendererLike,
  event: Event,
  managerOnContextLost?: (payload: WebGLContextLostEvent) => void,
): void {
  event.preventDefault();
  if (state.sharedRenderer !== deadRenderer) return;

  const lostLease = state.activeLease;
  state.activeLease = null;
  state.sharedRenderer = null;
  state.detachContextLost?.();
  state.detachContextLost = null;
  state.totalContextLosses += 1;

  if (lostLease) {
    state.totalEvictions += 1;
    try {
      lostLease.controller.dispose();
    } catch {
      // Ngữ cảnh WebGL đã mất; bỏ qua lỗi dọn dẹp thứ cấp để luôn rơi về poster tĩnh an toàn (TR-1).
    }
  }

  deadRenderer.setAnimationLoop(null);
  deadRenderer.domElement.remove?.();
  deadRenderer.dispose();

  const payload: WebGLContextLostEvent = {
    leaseId: lostLease?.leaseId ?? null,
    presetId: lostLease?.presetId ?? null,
    posterFallbackUrl: lostLease?.posterFallbackUrl ?? null,
  };
  lostLease?.onEvicted?.('context_lost');
  lostLease?.onContextLost?.(payload);
  managerOnContextLost?.(payload);
}

function ensureSharedRenderer(
  state: ManagerState,
  createRenderer: () => WebGLRendererLike,
  managerOnContextLost?: (payload: WebGLContextLostEvent) => void,
): WebGLRendererLike {
  if (state.sharedRenderer) return state.sharedRenderer;

  const nextRenderer = createRenderer();
  const listener = (event: Event) => {
    handleContextLostEvent(state, nextRenderer, event, managerOnContextLost);
  };
  nextRenderer.domElement.addEventListener?.('webglcontextlost', listener);
  state.detachContextLost = () => {
    nextRenderer.domElement.removeEventListener?.('webglcontextlost', listener);
  };
  state.sharedRenderer = nextRenderer;
  return nextRenderer;
}

function destroySharedRenderer(state: ManagerState): void {
  const rendererToDestroy = state.sharedRenderer;
  if (!rendererToDestroy) return;
  state.sharedRenderer = null;
  state.detachContextLost?.();
  state.detachContextLost = null;
  resetRendererSurface(rendererToDestroy);
  rendererToDestroy.dispose();
  rendererToDestroy.forceContextLoss();
}

function acquireSceneLease<TController extends { dispose(): void }>(
  state: ManagerState,
  createRenderer: () => WebGLRendererLike,
  acquireOptions: WebGLAcquireOptions<TController>,
  managerOnContextLost?: (payload: WebGLContextLostEvent) => void,
): WebGLLease<TController> {
  evictActiveLease(state, 'preempted');
  const renderer = ensureSharedRenderer(state, createRenderer, managerOnContextLost);
  const leaseId = `webgl-lease-${(state.leaseSeq += 1)}`;

  let controller: TController;
  try {
    controller = acquireOptions.mount({ renderer, leaseId, presetId: acquireOptions.presetId });
  } catch (error) {
    resetRendererSurface(renderer);
    throw error;
  }

  state.activeLease = {
    leaseId,
    presetId: acquireOptions.presetId,
    posterFallbackUrl: acquireOptions.posterFallbackUrl ?? null,
    controller,
    onEvicted: acquireOptions.onEvicted,
    onContextLost: acquireOptions.onContextLost,
  };
  state.totalAcquisitions += 1;

  return {
    leaseId,
    presetId: acquireOptions.presetId,
    controller,
    isActive: () => state.activeLease?.leaseId === leaseId,
    release: () => {
      if (state.activeLease?.leaseId !== leaseId) return;
      evictActiveLease(state, 'released');
    },
  };
}

// Quản lý Single Shared WebGL Context Pool khởi tạo lười, đảm bảo <= 1 context (NFR-2 / TR-1 / TC-025).
export function createWebGLContextManager(options?: WebGLContextManagerOptions): WebGLContextManager {
  const createRenderer = options?.createRenderer ?? createDefaultSharedRenderer;
  const state: ManagerState = {
    sharedRenderer: null,
    detachContextLost: null,
    activeLease: null,
    leaseSeq: 0,
    totalAcquisitions: 0,
    totalEvictions: 0,
    totalContextLosses: 0,
  };

  return {
    acquire: (acquireOptions) =>
      acquireSceneLease(state, createRenderer, acquireOptions, options?.onContextLost),
    releaseCurrent: () => evictActiveLease(state, 'released'),
    getMetrics: () => ({
      activeContextCount: state.sharedRenderer ? MAX_ACTIVE_WEBGL_CONTEXTS : 0,
      totalAcquisitions: state.totalAcquisitions,
      totalEvictions: state.totalEvictions,
      totalContextLosses: state.totalContextLosses,
    }),
    dispose() {
      try {
        evictActiveLease(state, 'manager_disposed');
      } finally {
        destroySharedRenderer(state);
      }
    },
  };
}
