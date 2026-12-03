import { describe, expect, it, vi } from 'vitest';
import type { ScenePresetRecord, ScenePresetRepositoryPort } from './ports/scenePresetRepositoryPort.js';
import type { SceneRecord, SceneRepositoryPort } from './ports/sceneRepositoryPort.js';
import { getMyScene } from './getMyScene.js';

const PRESET_V2: ScenePresetRecord = {
  id: 'preset_3d_tilt',
  slug: '3d-tilt-card',
  nameEn: '3D Glass Tilt Card',
  nameVi: 'Thẻ 3D Glass Tilt',
  category: 'profile-card',
  tier: 'free',
  status: 'active',
  licenseVerified: true,
  licenseSource: 'MIT',
  schemaVersion: 2,
  thumbnailUrl: null,
  heroKeyframe: { cameraPosition: [0, 0, 5.4], cameraTarget: [0, 0, 0], fovDeg: 36 },
  createdAt: '2026-12-01T00:00:00.000Z',
  parameterGroups: [
    {
      key: 'content',
      label: 'Content',
      parameters: [
        {
          type: 'string',
          key: 'headline',
          label: 'Headline',
          defaultValue: 'Hello',
          minLength: 1,
          maxLength: 80,
        },
        { type: 'string', key: 'subtitle', label: 'Subtitle', defaultValue: 'Default Sub', maxLength: 80 },
      ],
    },
  ],
};

function makeScene(overrides: Partial<SceneRecord> = {}): SceneRecord {
  return {
    id: 'scn_01',
    ownerId: 'usr_owner',
    presetId: 'preset_3d_tilt',
    schemaVersion: 2,
    title: 'My Tilt Card',
    parameters: { headline: 'Minh', subtitle: 'Builder' },
    cornerSignatureMode: 'platform_badge',
    customSignatureHandle: null,
    allowRemix: true,
    status: 'published',
    remixCount: 3,
    poster: {
      sceneId: 'scn_01',
      r2Key: 'posters/scn_01/abc123.webp',
      contentHash: 'abc123',
      width: 1080,
      height: 1350,
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
    createdAt: '2026-12-01T09:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}

function makeRepos(scene: SceneRecord | null, preset: ScenePresetRecord | null = PRESET_V2) {
  const sceneRepository: SceneRepositoryPort = {
    findSceneById: vi.fn(async () => scene),
    createScene: vi.fn(async () => {
      throw new Error('not used');
    }),
    updateSceneWithPoster: vi.fn(async () => {
      throw new Error('not used');
    }),
  };
  const presetRepository: ScenePresetRepositoryPort = {
    listAllPresets: vi.fn(async () => (preset ? [preset] : [])),
    findPresetById: vi.fn(async () => preset),
  };
  return { sceneRepository, presetRepository };
}

describe('getMyScene (SPEC-006, BR-018, BR-049)', () => {
  it('trả về 404 ERR_SCENE_NOT_FOUND khi cảnh không tồn tại và 403 ERR_FORBIDDEN_NOT_OWNER khi không phải chủ sở hữu', async () => {
    const missingRepos = makeRepos(null);
    await expect(getMyScene({ userId: 'usr_owner' }, 'scn_missing', missingRepos)).rejects.toMatchObject({
      code: 'ERR_SCENE_NOT_FOUND',
      httpStatus: 404,
    });

    const ownedRepos = makeRepos(makeScene());
    await expect(getMyScene({ userId: 'usr_intruder' }, 'scn_01', ownedRepos)).rejects.toMatchObject({
      code: 'ERR_FORBIDDEN_NOT_OWNER',
      httpStatus: 403,
    });
  });

  it('trả về SceneDto đúng chủ kèm poster.url và tự nâng schemaVersion cũ theo presetMigrations', async () => {
    const legacyScene = makeScene({ schemaVersion: 1, parameters: { headline: 'Legacy Minh' } });
    const repos = makeRepos(legacyScene, PRESET_V2);

    const dto = await getMyScene({ userId: 'usr_owner' }, 'scn_01', {
      ...repos,
      presetMigrations: {
        preset_3d_tilt: [
          {
            fromVersion: 1,
            toVersion: 2,
            migrate: (params) => ({ ...params, subtitle: 'Upgraded Sub' }),
          },
        ],
      },
    });

    expect(dto.id).toBe('scn_01');
    expect(dto.schemaVersion).toBe(2);
    expect(dto.parameters).toEqual({ headline: 'Legacy Minh', subtitle: 'Upgraded Sub' });
    expect(dto.poster?.url).toBe('/media/posters/scn_01/abc123.webp');
  });
});
