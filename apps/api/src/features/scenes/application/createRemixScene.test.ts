import { describe, expect, it, vi } from 'vitest';
import type { PresetParameterMigrationStep } from '@vibestage/contracts';
import { AppError, ERROR_CODE } from '@api/shared/errors/AppError.js';
import type { ScenePresetRecord } from './ports/scenePresetRepositoryPort.js';
import type { SceneRecord } from './ports/sceneRepositoryPort.js';
import type { RemixSourceRecord, SceneRemixRepositoryPort } from './ports/sceneRemixRepositoryPort.js';
import { createRemixScene } from './createRemixScene.js';

const FREE_ACTOR = { userId: 'usr_remixer_b', subscriptionPlan: 'free' } as const;
const PRO_ACTOR = { userId: 'usr_pro_c', subscriptionPlan: 'pro' } as const;

function makePreset(overrides: Partial<ScenePresetRecord> = {}): ScenePresetRecord {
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
    parameterGroups: [
      {
        key: 'copy',
        label: 'Copy',
        parameters: [
          { type: 'string', key: 'headline', label: 'H', defaultValue: 'Design Engineer', maxLength: 56 },
          { type: 'string', key: 'roleTag', label: 'R', defaultValue: 'AVAILABLE Q4', maxLength: 32 },
        ],
      },
      {
        key: 'palette',
        label: 'Palette',
        parameters: [{ type: 'color', key: 'accentColor', label: 'A', defaultValue: '#FF5500' }],
      },
      {
        key: 'motion',
        label: 'Motion',
        parameters: [{ type: 'number', key: 'tiltDepth', label: 'T', defaultValue: 0.75, min: 0, max: 1 }],
      },
    ],
    heroKeyframe: {
      cameraPosition: [0, 0, 5.4],
      cameraTarget: [0, 0, 0],
      fovDeg: 36,
      presetPose: { elapsedSec: 1.65, pitchRad: -0.14, yawRad: 0.22, rollRad: -0.04 },
    },
    thumbnailUrl: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeScene(overrides: Partial<SceneRecord> = {}): SceneRecord {
  return {
    id: 'scn_source_1',
    ownerId: 'usr_author_a',
    presetId: 'preset_3d_tilt',
    schemaVersion: 1,
    title: 'Minh Nguyen Private Portfolio Secret',
    parameters: {
      headline: 'Minh Nguyen Personal Bio',
      roleTag: 'CEO @ SecretCo',
      accentColor: '#11AAFF',
      tiltDepth: 0.35,
    },
    cornerSignatureMode: 'platform_badge',
    customSignatureHandle: null,
    allowRemix: true,
    status: 'published',
    remixCount: 2,
    poster: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeSource(overrides: Partial<RemixSourceRecord> = {}): RemixSourceRecord {
  return {
    scene: makeScene(),
    sourceOwnerPlan: 'free',
    sourceOwnerAccountStatus: 'active',
    preset: makePreset(),
    ...overrides,
  };
}

function makeRepo(source: RemixSourceRecord | null, persisted = true): SceneRemixRepositoryPort {
  return {
    findRemixSourceBySceneId: vi.fn().mockResolvedValue(source),
    persistRemixScene: vi.fn().mockResolvedValue(persisted),
  };
}

describe('createRemixScene use case (SPEC-009, BR-032..035, BR-049, TC-027..029)', () => {
  it('TC-027: tạo bản sao draft sạch (title theo preset, xóa chuỗi cá nhân, giữ style) và gọi persistRemixScene trả 201', async () => {
    const repo = makeRepo(makeSource());
    const result = await createRemixScene(FREE_ACTOR, 'scn_source_1', {
      remixRepository: repo,
      now: () => new Date('2026-12-02T10:00:00.000Z'),
    });

    expect(result.httpStatus).toBe(201);
    expect(result.body).toMatchObject({
      requiresProToSave: false,
      remixedSceneDraft: {
        title: '3D Glass Tilt Card',
        status: 'draft',
        parameters: {
          headline: 'Design Engineer',
          roleTag: 'AVAILABLE Q4',
          accentColor: '#11AAFF',
          tiltDepth: 0.35,
        },
      },
    });
    expect(result.body.remixedSceneDraft.id).toMatch(/^scn_[a-f0-9]{32}$/);
    expect(repo.persistRemixScene).toHaveBeenCalledWith(
      expect.objectContaining({
        sourceSceneId: 'scn_source_1',
        ownerId: FREE_ACTOR.userId,
        presetId: 'preset_3d_tilt',
        title: '3D Glass Tilt Card',
        createdAt: '2026-12-02T10:00:00.000Z',
      }),
    );
  });

  it('TC-028: chặn 403 ERR_REMIX_DISABLED khi chủ Pro tắt allowRemix và không ghi D1', async () => {
    const repo = makeRepo(makeSource({ scene: makeScene({ allowRemix: false }), sourceOwnerPlan: 'pro' }));
    await expect(
      createRemixScene(PRO_ACTOR, 'scn_source_1', { remixRepository: repo }),
    ).rejects.toMatchObject({ httpStatus: 403, code: ERROR_CODE.ERR_REMIX_DISABLED });
    expect(repo.persistRemixScene).not.toHaveBeenCalled();
  });

  it('TC-029: Free remix mẫu Pro trả 200 với id = null, requiresProToSave = true, không ghi D1; Pro remix mẫu Pro trả 201 và lưu D1', async () => {
    const proSource = makeSource({
      preset: makePreset({ id: 'preset_cube_showcase', slug: '3d-cube-showcase', tier: 'pro' }),
      scene: makeScene({ presetId: 'preset_cube_showcase' }),
      sourceOwnerPlan: 'pro',
    });

    const freeRepo = makeRepo(proSource);
    const freeRes = await createRemixScene(FREE_ACTOR, 'scn_source_1', { remixRepository: freeRepo });
    expect(freeRes).toMatchObject({
      httpStatus: 200,
      body: { requiresProToSave: true, remixedSceneDraft: { id: null, presetTier: 'pro' } },
    });
    expect(freeRepo.persistRemixScene).not.toHaveBeenCalled();

    const proRepo = makeRepo(proSource);
    const proRes = await createRemixScene(PRO_ACTOR, 'scn_source_1', { remixRepository: proRepo });
    expect(proRes.httpStatus).toBe(201);
    expect(proRes.body.requiresProToSave).toBe(false);
    expect(proRes.body.remixedSceneDraft.id).toMatch(/^scn_/);
    expect(proRepo.persistRemixScene).toHaveBeenCalledTimes(1);
  });

  it('BR-049 & kiểm tra đầu vào: nâng schemaVersion trước khi lọc riêng tư và chặn sớm sceneId rỗng / > 128 ký tự', async () => {
    const repo = makeRepo(
      makeSource({
        scene: makeScene({ schemaVersion: 1, parameters: { oldAccent: '#22EE77', headline: 'Private' } }),
        preset: makePreset({ schemaVersion: 2 }),
      }),
    );
    const migrations: Record<string, readonly PresetParameterMigrationStep[]> = {
      preset_3d_tilt: [
        {
          fromVersion: 1,
          toVersion: 2,
          migrate: (prev) => ({
            headline: typeof prev.headline === 'string' ? prev.headline : 'Migrated',
            roleTag: 'Private Role',
            accentColor: typeof prev.oldAccent === 'string' ? prev.oldAccent : '#FF5500',
            tiltDepth: 0.6,
          }),
        },
      ],
    };

    const res = await createRemixScene(FREE_ACTOR, 'scn_source_1', {
      remixRepository: repo,
      presetMigrations: migrations,
    });
    expect(res.body.remixedSceneDraft.schemaVersion).toBe(2);
    expect(res.body.remixedSceneDraft.parameters).toEqual({
      headline: 'Design Engineer',
      roleTag: 'AVAILABLE Q4',
      accentColor: '#22EE77',
      tiltDepth: 0.6,
    });

    const guardRepo = makeRepo(makeSource());
    for (const invalidId of ['   ', 's'.repeat(129)]) {
      await expect(
        createRemixScene(FREE_ACTOR, invalidId, { remixRepository: guardRepo }),
      ).rejects.toBeInstanceOf(AppError);
    }
    expect(guardRepo.findRemixSourceBySceneId).not.toHaveBeenCalled();
  });

  it('TOCTOU: khi persistRemixScene trả false, đọc lại để ném đúng 403 ERR_REMIX_DISABLED hoặc 404 (kể cả fallback)', async () => {
    const initial = makeSource({ sourceOwnerPlan: 'pro', scene: makeScene({ allowRemix: true }) });
    const locked = makeSource({ sourceOwnerPlan: 'pro', scene: makeScene({ allowRemix: false }) });
    const raceRepo: SceneRemixRepositoryPort = {
      findRemixSourceBySceneId: vi.fn().mockResolvedValueOnce(initial).mockResolvedValueOnce(locked),
      persistRemixScene: vi.fn().mockResolvedValue(false),
    };
    await expect(
      createRemixScene(PRO_ACTOR, 'scn_source_1', { remixRepository: raceRepo }),
    ).rejects.toMatchObject({ httpStatus: 403, code: ERROR_CODE.ERR_REMIX_DISABLED });

    for (const secondRead of [null, initial] as const) {
      const repo: SceneRemixRepositoryPort = {
        findRemixSourceBySceneId: vi.fn().mockResolvedValueOnce(initial).mockResolvedValueOnce(secondRead),
        persistRemixScene: vi.fn().mockResolvedValue(false),
      };
      await expect(
        createRemixScene(PRO_ACTOR, 'scn_source_1', { remixRepository: repo }),
      ).rejects.toMatchObject({ httpStatus: 404, code: ERROR_CODE.ERR_SCENE_NOT_FOUND });
    }
  });
});
