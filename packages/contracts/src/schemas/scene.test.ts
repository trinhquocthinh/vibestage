import { describe, expect, it } from 'vitest';
import { CORNER_SIGNATURE_MODE } from '../enums/cornerSignatureMode.js';
import { SCENE_STATUS } from '../enums/sceneStatus.js';
import {
  CornerSignatureModeSchema,
  CreateSceneBodySchema,
  SceneDtoSchema,
  ScenePosterDtoSchema,
  UpdateSceneJsonBodySchema,
  UpdateSceneTargetStatusSchema,
} from './scene.js';

describe('Scene schemas & CornerSignatureMode (SPEC-006)', () => {
  it('xác thực đầy đủ CornerSignatureMode, ScenePosterDto và SceneDto hợp lệ', () => {
    expect(CornerSignatureModeSchema.safeParse(CORNER_SIGNATURE_MODE.PLATFORM_BADGE).success).toBe(true);
    expect(CornerSignatureModeSchema.safeParse('invalid_mode').success).toBe(false);

    const poster = {
      url: '/media/posters/scn_01/abc123.webp',
      r2Key: 'posters/scn_01/abc123.webp',
      contentHash: 'abc123',
      width: 1080,
      height: 1080,
      updatedAt: '2026-11-29T00:00:00.000Z',
    };
    expect(ScenePosterDtoSchema.safeParse(poster).success).toBe(true);

    const scene = {
      id: 'scn_01',
      ownerId: 'usr_01',
      presetId: 'preset_3d_tilt',
      schemaVersion: 1,
      title: 'My Tilt Card',
      parameters: { headline: 'Hello', accentColor: '#FF5500', lightIntensity: 0.95 },
      cornerSignatureMode: CORNER_SIGNATURE_MODE.PLATFORM_BADGE,
      customSignatureHandle: null,
      allowRemix: true,
      status: SCENE_STATUS.PUBLISHED,
      remixCount: 0,
      poster,
      createdAt: '2026-11-29T00:00:00.000Z',
      updatedAt: '2026-11-29T00:00:00.000Z',
    };
    expect(SceneDtoSchema.safeParse(scene).success).toBe(true);
  });

  it('kiểm tra CreateSceneBodySchema, UpdateSceneTargetStatusSchema và UpdateSceneJsonBodySchema', () => {
    expect(
      CreateSceneBodySchema.safeParse({
        presetId: 'preset_3d_tilt',
        title: '  Launch Card  ',
        parameters: { headline: 'Hi' },
      }).success,
    ).toBe(true);
    expect(
      CreateSceneBodySchema.safeParse({
        presetId: 'preset_3d_tilt',
        title: '   ',
        parameters: {},
      }).success,
    ).toBe(false);

    expect(UpdateSceneTargetStatusSchema.safeParse('draft').success).toBe(true);
    expect(UpdateSceneTargetStatusSchema.safeParse('published').success).toBe(true);
    expect(UpdateSceneTargetStatusSchema.safeParse('suspended').success).toBe(false);

    expect(
      UpdateSceneJsonBodySchema.safeParse({
        title: 'Renamed',
        targetStatus: 'published',
        posterBase64: 'UklGRg==',
      }).success,
    ).toBe(true);
  });
});
