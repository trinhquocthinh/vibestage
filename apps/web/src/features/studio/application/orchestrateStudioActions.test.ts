import type { SceneDto, ScenePresetSummaryDto } from '@vibestage/contracts';
import { describe, expect, it, vi } from 'vitest';
import {
  loadInitialStudioCatalog,
  publishStudioSceneFlow,
  selectStudioPreset,
  toPublishedSnapshot,
  validateAndSyncParameterEdit,
} from './orchestrateStudioActions.js';
import { StudioApiError, type StudioApiPort } from './ports/studioApiPort.js';
import type { MountedStudioScene } from './ports/studioScenePort.js';

const PRESET: ScenePresetSummaryDto = {
  id: 'preset_3d_tilt',
  slug: '3d-tilt-card',
  name: '3D Glass Tilt Card',
  category: 'profile-card',
  tier: 'free',
  status: 'active',
  schemaVersion: 1,
  thumbnailUrl: null,
  heroKeyframe: { cameraPosition: [0, 0, 5.4], cameraTarget: [0, 0, 0], fovDeg: 36 },
  parameterGroups: [
    {
      key: 'copy',
      label: 'Copy',
      parameters: [
        {
          type: 'string',
          key: 'headline',
          label: 'Headline',
          defaultValue: 'Design Engineer',
          maxLength: 56,
        },
        { type: 'string', key: 'roleTag', label: 'Badge', defaultValue: 'OPEN', maxLength: 32 },
      ],
    },
    {
      key: 'palette',
      label: 'Palette',
      parameters: [{ type: 'color', key: 'accentColor', label: 'Accent', defaultValue: '#FF5500' }],
    },
    {
      key: 'lighting',
      label: 'Lighting',
      parameters: [
        { type: 'number', key: 'lightIntensity', label: 'Light', defaultValue: 0.95, min: 0.2, max: 1.4 },
      ],
    },
  ],
};

const PARAMS = { headline: 'Design Engineer', roleTag: 'OPEN', accentColor: '#FF5500', lightIntensity: 0.95 };
const USER = {
  id: 'usr_dev_studio',
  email: 'studio@dev.vibestage.local',
  displayName: 'Dev',
  subscriptionPlan: 'free' as const,
};
const DRAFT: SceneDto = {
  id: 'scn_draft_1',
  ownerId: USER.id,
  presetId: PRESET.id,
  schemaVersion: 1,
  title: 'My Tilt Card',
  parameters: PARAMS,
  cornerSignatureMode: 'platform_badge',
  customSignatureHandle: null,
  allowRemix: true,
  status: 'draft',
  remixCount: 0,
  poster: null,
  createdAt: '2026-11-29T10:00:00.000Z',
  updatedAt: '2026-11-29T10:00:00.000Z',
};
const PUBLISHED: SceneDto = {
  ...DRAFT,
  status: 'published',
  poster: {
    url: '/media/posters/scn_draft_1.webp',
    r2Key: 'posters/scn_draft_1.webp',
    contentHash: 'sha256_abc',
    width: 1080,
    height: 1350,
    updatedAt: '2026-11-29T10:01:00.000Z',
  },
};

const mockApi = (overrides: Partial<StudioApiPort> = {}): StudioApiPort => ({
  listPresets: vi.fn(async () => [PRESET]),
  ensureDevSession: vi.fn(async () => USER),
  createDraftScene: vi.fn(async () => DRAFT),
  publishSceneWithPoster: vi.fn(async () => PUBLISHED),
  ...overrides,
});

const mockScene = (): MountedStudioScene => ({
  updateParams: vi.fn(),
  setPointerTilt: vi.fn(),
  setReducedMotion: vi.fn(),
  resize: vi.fn(),
  capturePosterBlob: vi.fn(async () => new Blob(['webp-bytes'], { type: 'image/webp' })),
  dispose: vi.fn(),
});

const publishInput = (overrides = {}) => ({
  activePreset: PRESET,
  sceneId: null as string | null,
  title: 'My Tilt Card',
  validParameters: PARAMS,
  fieldErrors: {} as Record<string, string>,
  sessionUser: null as typeof USER | null,
  ...overrides,
});

describe('orchestrateStudioActions', () => {
  it('loadInitialStudioCatalog nạp preset mặc định, xử lý rỗng và lỗi API', async () => {
    const ok = await loadInitialStudioCatalog(mockApi());
    expect(ok.status).toBe('ready');
    expect(ok.validParameters).toEqual(PARAMS);

    const empty = await loadInitialStudioCatalog(mockApi({ listPresets: vi.fn(async () => []) }));
    expect(empty.status).toBe('empty');

    const apiErr = await loadInitialStudioCatalog(
      mockApi({
        listPresets: vi.fn(async () => Promise.reject(new StudioApiError('ERR_INTERNAL', 'DB down', 500))),
      }),
    );
    expect(apiErr.status).toBe('error');
    expect(apiErr.loadError).toContain('ERR_INTERNAL');

    const netErr = await loadInitialStudioCatalog(
      mockApi({ listPresets: vi.fn(async () => Promise.reject(new Error('Network down'))) }),
    );
    expect(netErr.loadError).toBe('Network down');

    const unknownErr = await loadInitialStudioCatalog(
      mockApi({ listPresets: vi.fn(async () => Promise.reject('raw-failure')) }),
    );
    expect(unknownErr.loadError).toBe('Unable to load scene presets.');
  });

  it('validateAndSyncParameterEdit đồng bộ 3D khi hợp lệ và giữ nguyên lastValidParameters khi lỗi TC-004', () => {
    const scene = mockScene();
    const ok = validateAndSyncParameterEdit(PRESET, PARAMS, PARAMS, 'headline', 'Live', scene);
    expect(ok.ok).toBe(true);
    expect(scene.updateParams).toHaveBeenCalledWith({ ...PARAMS, headline: 'Live' });

    vi.mocked(scene.updateParams).mockClear();
    const badHex = validateAndSyncParameterEdit(
      PRESET,
      ok.validParameters,
      ok.draftInputs,
      'accentColor',
      '#ZZZ',
      scene,
    );
    expect(badHex.ok).toBe(false);
    expect(badHex.validParameters.accentColor).toBe('#FF5500');
    expect(badHex.draftInputs.accentColor).toBe('#ZZZ');
    expect(badHex.fieldErrors.accentColor).toBeDefined();
    expect(scene.updateParams).not.toHaveBeenCalled();

    const tooLong = validateAndSyncParameterEdit(PRESET, PARAMS, PARAMS, 'headline', 'X'.repeat(60), scene);
    expect(tooLong.ok).toBe(false);
    expect(tooLong.validParameters.headline).toBe('Design Engineer');
    expect(tooLong.fieldErrors.headline).toBeDefined();
  });

  it('publishStudioSceneFlow seed session, chụp poster, tạo draft mới hoặc tái sử dụng sceneId', async () => {
    const api = mockApi();
    const scene = mockScene();

    const first = await publishStudioSceneFlow(publishInput(), api, scene);
    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.scene.poster?.url).toBe('/media/posters/scn_draft_1.webp');
      expect(toPublishedSnapshot(first.scene).status).toBe('published');
    }
    expect(api.ensureDevSession).toHaveBeenCalledTimes(1);
    expect(api.createDraftScene).toHaveBeenCalledTimes(1);

    const reuseApi = mockApi();
    const reused = await publishStudioSceneFlow(
      publishInput({ sceneId: 'scn_existing', sessionUser: USER }),
      reuseApi,
      scene,
    );
    expect(reused.ok).toBe(true);
    expect(reuseApi.ensureDevSession).not.toHaveBeenCalled();
    expect(reuseApi.createDraftScene).not.toHaveBeenCalled();
  });

  it('publishStudioSceneFlow từ chối preset thiếu, title rỗng, fieldErrors, thiếu scene và lỗi API', async () => {
    const api = mockApi();
    const scene = mockScene();

    expect((await publishStudioSceneFlow(publishInput({ activePreset: null }), api, scene)).ok).toBe(false);
    expect((await publishStudioSceneFlow(publishInput({ title: '   ' }), api, scene)).ok).toBe(false);
    expect(
      (await publishStudioSceneFlow(publishInput({ fieldErrors: { accentColor: 'Bad' } }), api, scene)).ok,
    ).toBe(false);
    expect((await publishStudioSceneFlow(publishInput(), api, null)).ok).toBe(false);

    const failApi = mockApi({
      publishSceneWithPoster: vi.fn(async () =>
        Promise.reject(new StudioApiError('ERR_POSTER_REQUIRED', 'No poster', 422)),
      ),
    });
    const failed = await publishStudioSceneFlow(publishInput(), failApi, scene);
    expect(failed.ok).toBe(false);
    if (!failed.ok) expect(failed.errorMessage).toContain('ERR_POSTER_REQUIRED');
  });

  it('selectStudioPreset đổi mẫu hợp lệ, đặt lại tham số mặc định và giữ nguyên state nếu không khớp', async () => {
    const win95: ScenePresetSummaryDto = {
      ...PRESET,
      id: 'preset_win95_card',
      slug: 'win95-nostalgia-card',
      name: 'Win95 Nostalgia Card',
      category: 'retro-ui',
      parameterGroups: [
        {
          key: 'window',
          label: 'Window Copy',
          parameters: [
            {
              type: 'string',
              key: 'windowTitle',
              label: 'Window Title',
              defaultValue: 'VIBESTAGE_95.EXE',
              maxLength: 32,
            },
          ],
        },
      ],
    };
    const loaded = await loadInitialStudioCatalog(
      mockApi({ listPresets: vi.fn(async () => [PRESET, win95]) }),
    );
    const switched = selectStudioPreset(loaded, 'preset_win95_card');
    expect(switched.activePreset?.id).toBe('preset_win95_card');
    expect(switched.title).toBe('Win95 Nostalgia Card');
    expect(switched.validParameters).toEqual({ windowTitle: 'VIBESTAGE_95.EXE' });
    expect(selectStudioPreset(switched, 'preset_win95_card')).toBe(switched);
    expect(selectStudioPreset(switched, 'preset_missing')).toBe(switched);
  });
});
