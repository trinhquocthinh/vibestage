import { ERROR_CODE, type HeroKeyframe, type ParameterGroups } from '@vibestage/contracts';
import { describe, expect, it, vi } from 'vitest';
import type { QuotaRepositoryPort } from '@api/features/billing/application/ports/quotaRepositoryPort.js';
import type { MediaStoragePort } from './ports/mediaStoragePort.js';
import type { ScenePresetRecord, ScenePresetRepositoryPort } from './ports/scenePresetRepositoryPort.js';
import type { SceneRecord, SceneRepositoryPort } from './ports/sceneRepositoryPort.js';
import { saveAndPublishScene } from './saveAndPublishScene.js';

const PARAMETER_GROUPS: ParameterGroups = [
  {
    key: 'copy',
    label: 'Copy',
    parameters: [
      { type: 'string', key: 'headline', label: 'Headline', defaultValue: 'Hello', maxLength: 56 },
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
];

const HERO_KEYFRAME: HeroKeyframe = { cameraPosition: [0, 0, 5.4], cameraTarget: [0, 0, 0], fovDeg: 36 };

function createPreset(overrides: Partial<ScenePresetRecord> = {}): ScenePresetRecord {
  return {
    id: 'preset_3d_tilt',
    slug: '3d-tilt-card',
    nameEn: '3D Glass Tilt Card',
    nameVi: 'Thẻ kính nghiêng 3D',
    category: 'profile-card',
    tier: 'free',
    status: 'active',
    licenseVerified: true,
    licenseSource: 'MIT',
    schemaVersion: 1,
    parameterGroups: PARAMETER_GROUPS,
    heroKeyframe: HERO_KEYFRAME,
    thumbnailUrl: null,
    createdAt: '2026-11-29T00:00:00.000Z',
    ...overrides,
  };
}

function createExistingScene(overrides: Partial<SceneRecord> = {}): SceneRecord {
  return {
    id: 'scn_01',
    ownerId: 'usr_a',
    presetId: 'preset_3d_tilt',
    schemaVersion: 1,
    title: 'My Scene',
    parameters: { headline: 'Hello', accentColor: '#FF5500', lightIntensity: 0.95 },
    cornerSignatureMode: 'platform_badge',
    customSignatureHandle: null,
    allowRemix: true,
    status: 'draft',
    remixCount: 0,
    poster: null,
    createdAt: '2026-11-29T00:00:00.000Z',
    updatedAt: '2026-11-29T00:00:00.000Z',
    ...overrides,
  };
}

function createValidWebpBytes(seedByte = 1, size = 32): Uint8Array {
  const bytes = new Uint8Array(size);
  bytes.set([0x52, 0x49, 0x46, 0x46, 0x18, 0x00, 0x00, 0x00], 0);
  bytes.set([0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x58], 8);
  bytes[24] = 1079 & 0xff;
  bytes[25] = (1079 >> 8) & 0xff;
  bytes[27] = 1079 & 0xff;
  bytes[28] = (1079 >> 8) & 0xff;
  bytes[31] = seedByte;
  return bytes;
}

function makeDeps(opts?: { existing?: SceneRecord | null; quotaMaxUploadBytes?: number }) {
  const existing = opts?.existing ?? null;
  const presetRepository: ScenePresetRepositoryPort = {
    listAllPresets: vi.fn(),
    findPresetById: vi.fn().mockResolvedValue(createPreset()),
  };
  const sceneRepository: SceneRepositoryPort = {
    findSceneById: vi.fn().mockResolvedValue(existing),
    createScene: vi.fn().mockImplementation(async (input) =>
      createExistingScene({
        id: input.id,
        ownerId: input.ownerId,
        title: input.title,
        parameters: input.parameters,
        status: input.status,
      }),
    ),
    updateSceneWithPoster: vi.fn().mockImplementation(async (input) => ({
      ...(existing ?? createExistingScene()),
      schemaVersion: input.schemaVersion,
      title: input.title,
      parameters: input.parameters,
      status: input.status,
      updatedAt: input.updatedAt,
      poster: input.poster ? { sceneId: (existing ?? createExistingScene()).id, ...input.poster } : null,
    })),
  };
  const mediaStorage: MediaStoragePort = {
    putObject: vi.fn().mockResolvedValue(undefined),
    getObject: vi.fn(),
    deleteObject: vi.fn().mockResolvedValue(undefined),
  };
  const quotaRepository: QuotaRepositoryPort | undefined =
    opts?.quotaMaxUploadBytes !== undefined
      ? {
          findByPlan: vi.fn().mockResolvedValue({
            plan: 'free',
            maxDailySocialExports: 20,
            maxActiveStageBlocks: 3,
            maxCarouselSlides: 10,
            maxUploadBytes: opts.quotaMaxUploadBytes,
            maxDailyExportsPerNetwork: 30,
            updatedAt: '2026-12-01T00:00:00.000Z',
          }),
        }
      : undefined;

  return { presetRepository, sceneRepository, mediaStorage, quotaRepository };
}

describe('saveAndPublishScene (SPEC-006, TR-4, BR-012)', () => {
  it('tạo Scene mới ở trạng thái draft sau khi kiểm tra tham số hợp lệ qua validateSceneParameters', async () => {
    const deps = makeDeps();
    const created = await saveAndPublishScene(
      {
        actor: { userId: 'usr_a', subscriptionPlan: 'free' },
        presetId: 'preset_3d_tilt',
        title: 'Launch Hero',
        parameters: { headline: 'Ship Fast', accentColor: '#22D3EE', lightIntensity: 1.1 },
      },
      { ...deps, generateId: () => 'scn_new_01' },
    );

    expect(created.id).toBe('scn_new_01');
    expect(created.status).toBe('draft');
    expect(created.poster).toBeNull();
    expect(deps.sceneRepository.createScene).toHaveBeenCalledTimes(1);
    expect(deps.mediaStorage.putObject).not.toHaveBeenCalled();
  });

  it('từ chối lưu khi tham số sai miền giá trị bằng ERR_INVALID_SCENE_PARAMETER (422)', async () => {
    const deps = makeDeps();
    await expect(
      saveAndPublishScene(
        {
          actor: { userId: 'usr_a', subscriptionPlan: 'free' },
          presetId: 'preset_3d_tilt',
          title: 'Bad Params',
          parameters: { headline: 'Ok', accentColor: 'not-a-hex', lightIntensity: 99 },
        },
        deps,
      ),
    ).rejects.toMatchObject({ code: ERROR_CODE.ERR_INVALID_SCENE_PARAMETER, httpStatus: 422 });
    expect(deps.sceneRepository.createScene).not.toHaveBeenCalled();
  });

  it('TR-4: băm & lưu poster mới lên R2, cập nhật DB và xóa previousPosterR2Key cũ khi đổi key', async () => {
    const existing = createExistingScene({
      status: 'published',
      poster: {
        sceneId: 'scn_01',
        r2Key: 'posters/scn_01/oldhash1234567890.webp',
        contentHash: 'oldhash1234567890',
        width: 1080,
        height: 1080,
        updatedAt: '2026-11-28T00:00:00.000Z',
      },
    });
    const deps = makeDeps({ existing });

    const updated = await saveAndPublishScene(
      {
        actor: { userId: 'usr_a', subscriptionPlan: 'free' },
        sceneId: 'scn_01',
        parameters: { headline: 'Updated', accentColor: '#4ADE80', lightIntensity: 0.8 },
        targetStatus: 'published',
        posterBytes: createValidWebpBytes(42),
      },
      deps,
    );

    expect(updated.status).toBe('published');
    expect(updated.poster?.url).toMatch(/^\/media\/posters\/scn_01\/[0-9a-f]{16}\.webp$/);
    expect(deps.mediaStorage.putObject).toHaveBeenCalledTimes(1);
    expect(deps.mediaStorage.deleteObject).toHaveBeenCalledWith('posters/scn_01/oldhash1234567890.webp');
  });

  it('trả 404 ERR_SCENE_NOT_FOUND khi cập nhật cảnh không tồn tại', async () => {
    const deps = makeDeps({ existing: null });
    await expect(
      saveAndPublishScene(
        { actor: { userId: 'usr_a', subscriptionPlan: 'free' }, sceneId: 'scn_missing', title: 'Nope' },
        deps,
      ),
    ).rejects.toMatchObject({ code: ERROR_CODE.ERR_SCENE_NOT_FOUND, httpStatus: 404 });
  });

  it('BR-012: đọc động maxUploadBytes từ quotaRepository khi kiểm tra poster và chặn 413 nếu vượt trần', async () => {
    const deps = makeDeps({ existing: createExistingScene(), quotaMaxUploadBytes: 64 });
    await expect(
      saveAndPublishScene(
        {
          actor: { userId: 'usr_a', subscriptionPlan: 'free' },
          sceneId: 'scn_01',
          targetStatus: 'published',
          posterBytes: createValidWebpBytes(7, 128),
        },
        deps,
      ),
    ).rejects.toMatchObject({ code: ERROR_CODE.ERR_MEDIA_TOO_LARGE, httpStatus: 413 });
    expect(deps.quotaRepository?.findByPlan).toHaveBeenCalledWith('free');
    expect(deps.mediaStorage.putObject).not.toHaveBeenCalled();
  });

  it('SPEC-020: nâng cấp tham số Scene cũ từ v1 lên schemaVersion=2 của mẫu và trả 500 nếu thiếu bước chuyển đổi', async () => {
    const v1Scene = createExistingScene({
      schemaVersion: 1,
      parameters: { headline: 'Old V1', accentColor: '#FF5500', glow: 1.2 },
    });
    const deps = makeDeps({ existing: v1Scene });
    deps.presetRepository.findPresetById = vi.fn().mockResolvedValue(createPreset({ schemaVersion: 2 }));

    const upgraded = await saveAndPublishScene(
      { actor: { userId: 'usr_a', subscriptionPlan: 'free' }, sceneId: 'scn_01', title: 'Upgraded' },
      {
        ...deps,
        presetMigrations: {
          preset_3d_tilt: [
            {
              fromVersion: 1,
              toVersion: 2,
              migrate: ({ glow, ...rest }) => ({
                ...rest,
                lightIntensity: typeof glow === 'number' ? glow : 0.9,
              }),
            },
          ],
        },
      },
    );
    expect(upgraded.schemaVersion).toBe(2);
    expect(upgraded.parameters).toEqual({ headline: 'Old V1', accentColor: '#FF5500', lightIntensity: 1.2 });

    await expect(
      saveAndPublishScene(
        { actor: { userId: 'usr_a', subscriptionPlan: 'free' }, sceneId: 'scn_01', title: 'Missing' },
        { ...deps, presetMigrations: { preset_3d_tilt: [] } },
      ),
    ).rejects.toMatchObject({ code: ERROR_CODE.ERR_SCHEMA_MIGRATION_MISSING, httpStatus: 500 });
  });
});
