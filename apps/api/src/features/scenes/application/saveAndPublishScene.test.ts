import { ERROR_CODE, type HeroKeyframe, type ParameterGroups } from '@vibestage/contracts';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '@api/shared/errors/AppError.js';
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

const HERO_KEYFRAME: HeroKeyframe = {
  cameraPosition: [0, 0, 5.4],
  cameraTarget: [0, 0, 0],
  fovDeg: 36,
};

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

function createValidWebpBytes(seedByte = 1): Uint8Array {
  const bytes = new Uint8Array(32);
  bytes.set([0x52, 0x49, 0x46, 0x46, 0x18, 0x00, 0x00, 0x00], 0);
  bytes.set([0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x58], 8);
  bytes[24] = 1079 & 0xff;
  bytes[25] = (1079 >> 8) & 0xff;
  bytes[27] = 1079 & 0xff;
  bytes[28] = (1079 >> 8) & 0xff;
  bytes[31] = seedByte;
  return bytes;
}

describe('saveAndPublishScene (SPEC-006, TR-4)', () => {
  it('tạo Scene mới ở trạng thái draft sau khi kiểm tra tham số hợp lệ qua validateSceneParameters', async () => {
    const presetRepository: ScenePresetRepositoryPort = {
      listAllPresets: vi.fn(),
      findPresetById: vi.fn().mockResolvedValue(createPreset()),
    };
    const sceneRepository: SceneRepositoryPort = {
      findSceneById: vi.fn(),
      createScene: vi.fn().mockImplementation(async (input) =>
        createExistingScene({
          id: input.id,
          ownerId: input.ownerId,
          title: input.title,
          parameters: input.parameters,
          status: input.status,
        }),
      ),
      updateSceneWithPoster: vi.fn(),
    };
    const mediaStorage: MediaStoragePort = {
      putObject: vi.fn(),
      getObject: vi.fn(),
      deleteObject: vi.fn(),
    };

    const created = await saveAndPublishScene(
      {
        actor: { userId: 'usr_a', subscriptionPlan: 'free' },
        presetId: 'preset_3d_tilt',
        title: 'Launch Hero',
        parameters: { headline: 'Ship Fast', accentColor: '#22D3EE', lightIntensity: 1.1 },
      },
      { presetRepository, sceneRepository, mediaStorage, generateId: () => 'scn_new_01' },
    );

    expect(created.id).toBe('scn_new_01');
    expect(created.status).toBe('draft');
    expect(created.poster).toBeNull();
    expect(sceneRepository.createScene).toHaveBeenCalledTimes(1);
    expect(mediaStorage.putObject).not.toHaveBeenCalled();
  });

  it('từ chối lưu khi tham số sai miền giá trị bằng ERR_INVALID_SCENE_PARAMETER (422)', async () => {
    const presetRepository: ScenePresetRepositoryPort = {
      listAllPresets: vi.fn(),
      findPresetById: vi.fn().mockResolvedValue(createPreset()),
    };
    const sceneRepository: SceneRepositoryPort = {
      findSceneById: vi.fn(),
      createScene: vi.fn(),
      updateSceneWithPoster: vi.fn(),
    };
    const mediaStorage: MediaStoragePort = {
      putObject: vi.fn(),
      getObject: vi.fn(),
      deleteObject: vi.fn(),
    };

    await expect(
      saveAndPublishScene(
        {
          actor: { userId: 'usr_a', subscriptionPlan: 'free' },
          presetId: 'preset_3d_tilt',
          title: 'Bad Params',
          parameters: { headline: 'Ok', accentColor: 'not-a-hex', lightIntensity: 99 },
        },
        { presetRepository, sceneRepository, mediaStorage },
      ),
    ).rejects.toMatchObject({ code: ERROR_CODE.ERR_INVALID_SCENE_PARAMETER, httpStatus: 422 });
    expect(sceneRepository.createScene).not.toHaveBeenCalled();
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
    const presetRepository: ScenePresetRepositoryPort = {
      listAllPresets: vi.fn(),
      findPresetById: vi.fn().mockResolvedValue(createPreset()),
    };
    const sceneRepository: SceneRepositoryPort = {
      findSceneById: vi.fn().mockResolvedValue(existing),
      createScene: vi.fn(),
      updateSceneWithPoster: vi.fn().mockImplementation(async (input) => ({
        ...existing,
        title: input.title,
        parameters: input.parameters,
        status: input.status,
        updatedAt: input.updatedAt,
        poster: input.poster ? { sceneId: existing.id, ...input.poster } : existing.poster,
      })),
    };
    const mediaStorage: MediaStoragePort = {
      putObject: vi.fn().mockResolvedValue(undefined),
      getObject: vi.fn(),
      deleteObject: vi.fn().mockResolvedValue(undefined),
    };

    const updated = await saveAndPublishScene(
      {
        actor: { userId: 'usr_a', subscriptionPlan: 'free' },
        sceneId: 'scn_01',
        parameters: { headline: 'Updated', accentColor: '#4ADE80', lightIntensity: 0.8 },
        targetStatus: 'published',
        posterBytes: createValidWebpBytes(42),
      },
      { presetRepository, sceneRepository, mediaStorage },
    );

    expect(updated.status).toBe('published');
    expect(updated.poster?.url).toMatch(/^\/media\/posters\/scn_01\/[0-9a-f]{16}\.webp$/);
    expect(mediaStorage.putObject).toHaveBeenCalledTimes(1);
    expect(sceneRepository.updateSceneWithPoster).toHaveBeenCalledTimes(1);
    expect(mediaStorage.deleteObject).toHaveBeenCalledWith('posters/scn_01/oldhash1234567890.webp');
  });

  it('trả 404 ERR_SCENE_NOT_FOUND khi cập nhật cảnh không tồn tại', async () => {
    const presetRepository: ScenePresetRepositoryPort = {
      listAllPresets: vi.fn(),
      findPresetById: vi.fn(),
    };
    const sceneRepository: SceneRepositoryPort = {
      findSceneById: vi.fn().mockResolvedValue(null),
      createScene: vi.fn(),
      updateSceneWithPoster: vi.fn(),
    };
    const mediaStorage: MediaStoragePort = {
      putObject: vi.fn(),
      getObject: vi.fn(),
      deleteObject: vi.fn(),
    };

    try {
      await saveAndPublishScene(
        {
          actor: { userId: 'usr_a', subscriptionPlan: 'free' },
          sceneId: 'scn_missing',
          title: 'Nope',
        },
        { presetRepository, sceneRepository, mediaStorage },
      );
      expect.fail('Kỳ vọng ném lỗi ERR_SCENE_NOT_FOUND.');
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe(ERROR_CODE.ERR_SCENE_NOT_FOUND);
      expect((error as AppError).httpStatus).toBe(404);
    }
  });
});
