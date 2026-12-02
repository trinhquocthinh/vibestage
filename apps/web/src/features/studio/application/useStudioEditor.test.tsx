import type { SceneDto, ScenePresetSummaryDto } from '@vibestage/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StudioApiError, type StudioApiPort } from './ports/studioApiPort.js';
import type { MountedStudioScene } from './ports/studioScenePort.js';

const { navigateSpy, hookHarness } = vi.hoisted(() => {
  const states: unknown[] = [];
  const refs: { current: unknown }[] = [];
  const effects: { deps: readonly unknown[] | undefined; cleanup?: () => void }[] = [];
  let cursor = { state: 0, ref: 0, effect: 0 };

  return {
    navigateSpy: vi.fn(),
    hookHarness: {
      reset() {
        for (const eff of effects) eff.cleanup?.();
        states.length = 0;
        refs.length = 0;
        effects.length = 0;
        cursor = { state: 0, ref: 0, effect: 0 };
      },
      render<T>(run: () => T): T {
        cursor = { state: 0, ref: 0, effect: 0 };
        return run();
      },
      useState<T>(init: T | (() => T)): [T, (next: T | ((prev: T) => T)) => void] {
        const idx = cursor.state++;
        if (!(idx in states)) states[idx] = typeof init === 'function' ? (init as () => T)() : init;
        const set = (next: T | ((prev: T) => T)) => {
          states[idx] = typeof next === 'function' ? (next as (p: T) => T)(states[idx] as T) : next;
        };
        return [states[idx] as T, set];
      },
      useRef<T>(init: T): { current: T } {
        const idx = cursor.ref++;
        if (!refs[idx]) refs[idx] = { current: init };
        return refs[idx] as { current: T };
      },
      useCallback<T>(fn: T): T {
        return fn;
      },
      useEffect(fn: () => void | (() => void), deps?: readonly unknown[]) {
        const idx = cursor.effect++;
        const prev = effects[idx];
        const changed = !prev || !deps || !prev.deps || deps.some((d, i) => !Object.is(d, prev.deps?.[i]));
        if (changed) {
          prev?.cleanup?.();
          const cleanup = fn();
          effects[idx] = { deps, ...(typeof cleanup === 'function' ? { cleanup } : {}) };
        }
      },
    },
  };
});

vi.mock('react', () => ({
  useState: hookHarness.useState,
  useRef: hookHarness.useRef,
  useCallback: hookHarness.useCallback,
  useEffect: hookHarness.useEffect,
}));
vi.mock('@web/shared/routing/appRoute.js', () => ({ navigateToAppRoute: navigateSpy }));

import { useStudioEditor } from './useStudioEditor.js';

function makePreset(id: string, slug: string): ScenePresetSummaryDto {
  return {
    id,
    slug,
    name: id,
    category: 'profile-card',
    tier: 'free',
    status: 'active',
    schemaVersion: 1,
    thumbnailUrl: null,
    heroKeyframe: { cameraPosition: [0, 0, 5.4], cameraTarget: [0, 0, 0], fovDeg: 36 },
    parameterGroups: [
      {
        key: 'content',
        label: 'Content',
        parameters: [
          {
            type: 'string',
            key: 'headline',
            label: 'Headline',
            defaultValue: 'Default',
            minLength: 1,
            maxLength: 80,
          },
        ],
      },
    ],
  };
}

const PRESETS = [makePreset('preset_3d_tilt', '3d-tilt-card'), makePreset('preset_polaroid', 'polaroid')];
const SCENE_DTO: SceneDto = {
  id: 'scn_owned_1',
  ownerId: 'usr_dev_studio',
  presetId: 'preset_3d_tilt',
  schemaVersion: 1,
  title: 'Custom Tilt Title',
  parameters: { headline: 'Edited Headline' },
  cornerSignatureMode: 'platform_badge',
  customSignatureHandle: null,
  allowRemix: true,
  status: 'published',
  remixCount: 2,
  poster: {
    url: '/media/posters/scn_owned_1/hash1.webp',
    r2Key: 'posters/scn_owned_1/hash1.webp',
    contentHash: 'hash1',
    width: 1080,
    height: 1350,
    updatedAt: '2026-12-01T10:00:00.000Z',
  },
  createdAt: '2026-12-01T09:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};

function makePort(overrides: Partial<StudioApiPort> = {}): StudioApiPort {
  return {
    listPresets: vi.fn(async () => PRESETS),
    getSessionUser: vi.fn(async () => ({
      id: 'usr_dev_studio',
      email: 'studio@dev.vibestage.local',
      displayName: 'Dev studio',
      subscriptionPlan: 'free' as const,
    })),
    getSceneById: vi.fn(async () => SCENE_DTO),
    createDraftScene: vi.fn(async () => SCENE_DTO),
    publishSceneWithPoster: vi.fn(async () => SCENE_DTO),
    unpublishScene: vi.fn(async (): Promise<SceneDto> => ({ ...SCENE_DTO, status: 'draft' })),
    ...overrides,
  };
}

function makeSceneHandle(): MountedStudioScene {
  return {
    updateParams: vi.fn(),
    setPointerTilt: vi.fn(),
    setReducedMotion: vi.fn(),
    resize: vi.fn(),
    capturePosterBlob: vi.fn(async () => new Blob(['webp'], { type: 'image/webp' })),
    dispose: vi.fn(),
  };
}

const flush = () => new Promise<void>((r) => setTimeout(r, 0));

describe('useStudioEditor (SPEC-006, TC-018, TC-019)', () => {
  beforeEach(() => {
    hookHarness.reset();
    navigateSpy.mockReset();
  });

  it('nạp /scenes/:sceneId đồng bộ updateParams WebGL, publish chụp lại poster và thu hồi về draft (TC-018, TC-019)', async () => {
    const port = makePort();
    const handle = makeSceneHandle();
    const first = hookHarness.render(() => useStudioEditor(port, null, undefined, 'scn_owned_1'));
    first.attachSceneHandle(handle);
    expect(first.getSceneHandle()).toBe(handle);

    await flush();
    const hydrated = hookHarness.render(() => useStudioEditor(port, null, undefined, 'scn_owned_1'));
    expect(hydrated.state.sceneId).toBe('scn_owned_1');
    expect(hydrated.state.title).toBe('Custom Tilt Title');
    expect(handle.updateParams).toHaveBeenCalledWith({ headline: 'Edited Headline' });

    hydrated.onTitleChange('Updated Title');
    hydrated.onParameterChange('headline', 'Next Line');
    hookHarness.render(() => useStudioEditor(port, null, undefined, 'scn_owned_1')).onPublish();
    await flush();
    expect(port.publishSceneWithPoster).toHaveBeenCalledTimes(1);

    hookHarness.render(() => useStudioEditor(port, null, undefined, 'scn_owned_1')).onUnpublishScene();
    await flush();
    const afterUnpub = hookHarness.render(() => useStudioEditor(port, null, undefined, 'scn_owned_1'));
    expect(afterUnpub.state.publishedScene?.status).toBe('draft');
    expect(afterUnpub.state.handoffNotice).toContain('draft');
  });

  it('chặn gắn nhầm sceneId khi preset không nằm trong catalog active và chống stale unpublish khi đổi preset', async () => {
    const depPort = makePort({
      getSceneById: vi.fn(async () => ({ ...SCENE_DTO, presetId: 'preset_deprecated_old' })),
    });
    hookHarness.render(() => useStudioEditor(depPort, null, undefined, 'scn_owned_1'));
    await flush();
    const afterDep = hookHarness.render(() => useStudioEditor(depPort, null, undefined, 'scn_owned_1'));
    expect(afterDep.state.sceneId).toBeNull();
    expect(afterDep.state.publishedScene).toBeNull();
    expect(afterDep.state.publishError).toContain('ERR_PRESET_DEPRECATED');

    hookHarness.reset();
    let resolveUnpub: ((s: SceneDto) => void) | undefined;
    const slowPort = makePort({
      unpublishScene: vi.fn(
        () =>
          new Promise<SceneDto>((resolve) => {
            resolveUnpub = resolve;
          }),
      ),
    });
    hookHarness.render(() => useStudioEditor(slowPort, null, undefined, 'scn_owned_1'));
    await flush();
    const loaded = hookHarness.render(() => useStudioEditor(slowPort, null, undefined, 'scn_owned_1'));
    loaded.onUnpublishScene();
    loaded.onSelectPreset('preset_polaroid');
    resolveUnpub?.({ ...SCENE_DTO, status: 'draft' });
    await flush();
    const afterSwitch = hookHarness.render(() => useStudioEditor(slowPort, null, undefined, 'scn_owned_1'));
    expect(afterSwitch.state.activePreset?.id).toBe('preset_polaroid');
    expect(afterSwitch.state.sceneId).toBeNull();
    expect(afterSwitch.state.publishedScene).toBeNull();
  });

  it('mã hóa phân đoạn sceneId khi 401 redirect và báo lỗi ERR_* khi 403/unpublish lỗi', async () => {
    const unauthPort = makePort({
      getSceneById: vi.fn(async () => Promise.reject(new StudioApiError('ERR_UNAUTHORIZED', 'Login', 401))),
    });
    hookHarness.render(() => useStudioEditor(unauthPort, null, undefined, 'scn?x=1'));
    await flush();
    expect(navigateSpy).toHaveBeenCalledWith('/login?next=%2Fscenes%2Fscn%253Fx%253D1');

    hookHarness.reset();
    const suspPort = makePort({
      unpublishScene: vi.fn(async () =>
        Promise.reject(new StudioApiError('ERR_RESOURCE_SUSPENDED', 'Suspended', 403)),
      ),
    });
    hookHarness.render(() => useStudioEditor(suspPort, null, undefined, 'scn_owned_1'));
    await flush();
    hookHarness.render(() => useStudioEditor(suspPort, null, undefined, 'scn_owned_1')).onUnpublishScene();
    await flush();
    const afterSusp = hookHarness.render(() => useStudioEditor(suspPort, null, undefined, 'scn_owned_1'));
    expect(afterSusp.state.publishError).toContain('ERR_RESOURCE_SUSPENDED');
    afterSusp.onRetry();
    expect(
      hookHarness.render(() => useStudioEditor(suspPort, null, undefined, 'scn_owned_1')).state.status,
    ).toBe('loading');
  });
});
