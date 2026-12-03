import { describe, expect, it } from 'vitest';
import { SCENE_STATUS } from '../enums/sceneStatus.js';
import { STAGE_BLOCK_STATUS, StageBlockStatusSchema } from '../enums/stageBlockStatus.js';
import { STAGE_GRID_SPAN, StageGridSpanSchema } from '../enums/stageGridSpan.js';
import { STAGE_PROFILE_STATUS, StageProfileStatusSchema } from '../enums/stageProfileStatus.js';
import {
  MyStageProfileResponseSchema,
  MyStageProfileSceneItemSchema,
  StageBlockDtoSchema,
  StageBlockInputSchema,
  StageProfileDtoSchema,
  UpsertStageProfileRequestSchema,
} from './stageProfile.js';

describe('StageProfile & StageBlock schemas (SPEC-007, SPEC-015)', () => {
  it('xác thực các enum StageProfileStatus, StageBlockStatus và StageGridSpan', () => {
    expect(StageProfileStatusSchema.safeParse(STAGE_PROFILE_STATUS.DRAFT).success).toBe(true);
    expect(StageProfileStatusSchema.safeParse(STAGE_PROFILE_STATUS.PUBLISHED).success).toBe(true);
    expect(StageProfileStatusSchema.safeParse(STAGE_PROFILE_STATUS.SUSPENDED).success).toBe(true);
    expect(StageProfileStatusSchema.safeParse('archived_by_downgrade').success).toBe(false);

    expect(StageBlockStatusSchema.safeParse(STAGE_BLOCK_STATUS.PUBLISHED).success).toBe(true);
    expect(StageBlockStatusSchema.safeParse(STAGE_BLOCK_STATUS.ARCHIVED_BY_DOWNGRADE).success).toBe(true);
    expect(StageBlockStatusSchema.safeParse('draft').success).toBe(false);

    expect(StageGridSpanSchema.safeParse(STAGE_GRID_SPAN.ONE_BY_ONE).success).toBe(true);
    expect(StageGridSpanSchema.safeParse(STAGE_GRID_SPAN.TWO_BY_ONE).success).toBe(true);
    expect(StageGridSpanSchema.safeParse(STAGE_GRID_SPAN.TWO_BY_TWO).success).toBe(true);
    expect(StageGridSpanSchema.safeParse('3x3').success).toBe(false);
  });

  it('xác thực UpsertStageProfileRequestSchema và cho phép domain xử lý handle/targetUrl chi tiết', () => {
    const validRequest = UpsertStageProfileRequestSchema.safeParse({
      handle: 'Studio',
      displayName: '  Minh Nguyen  ',
      bio: 'Nhà thiết kế 3D tương tác',
      hideFooterBadge: false,
      targetStatus: 'published',
      blocks: [
        {
          sceneId: 'scn_01',
          gridSpan: '2x1',
          orderIndex: 0,
          targetUrl: 'javascript:alert(1)',
        },
        {
          sceneId: 'scn_02',
          gridSpan: '1x1',
          orderIndex: 1,
          targetUrl: null,
        },
      ],
    });
    expect(validRequest.success).toBe(true);
    if (validRequest.success) {
      expect(validRequest.data.displayName).toBe('Minh Nguyen');
    }

    // Từ chối displayName rỗng, bio vượt 280 ký tự, targetStatus = suspended, orderIndex âm.
    expect(
      UpsertStageProfileRequestSchema.safeParse({
        handle: 'minh-design',
        displayName: '   ',
        targetStatus: 'draft',
        blocks: [],
      }).success,
    ).toBe(false);
    expect(
      UpsertStageProfileRequestSchema.safeParse({
        handle: 'minh-design',
        displayName: 'Minh',
        bio: 'x'.repeat(281),
        targetStatus: 'draft',
        blocks: [],
      }).success,
    ).toBe(false);
    expect(
      UpsertStageProfileRequestSchema.safeParse({
        handle: 'minh-design',
        displayName: 'Minh',
        targetStatus: 'suspended',
        blocks: [],
      }).success,
    ).toBe(false);
    expect(
      StageBlockInputSchema.safeParse({
        sceneId: 'scn_01',
        gridSpan: '1x1',
        orderIndex: -1,
      }).success,
    ).toBe(false);

    // Cho phép chuỗi handle rỗng, targetUrl dài 2049 ký tự và danh sách 101 khối đi qua Zod để tầng domain trả đúng mã 409/422/403.
    expect(
      UpsertStageProfileRequestSchema.safeParse({
        handle: '',
        displayName: 'Minh',
        targetStatus: 'draft',
        blocks: Array.from({ length: 101 }, (_, index) => ({
          sceneId: `scn_${index}`,
          gridSpan: '1x1',
          orderIndex: index,
          targetUrl: index === 0 ? `https://github.com/${'a'.repeat(2030)}` : null,
        })),
      }).success,
    ).toBe(true);

    // Chặn trần thô chống DoS vượt quá giới hạn bảo vệ.
    expect(
      UpsertStageProfileRequestSchema.safeParse({
        handle: 'a'.repeat(129),
        displayName: 'Minh',
        targetStatus: 'draft',
        blocks: [],
      }).success,
    ).toBe(false);
    expect(
      StageBlockInputSchema.safeParse({
        sceneId: 'scn_01',
        gridSpan: '1x1',
        orderIndex: 0,
        targetUrl: 'a'.repeat(4097),
      }).success,
    ).toBe(false);
  });

  it('xác thực StageBlockDtoSchema, StageProfileDtoSchema và MyStageProfileResponseSchema', () => {
    const block = {
      id: 'blk_01',
      sceneId: 'scn_01',
      gridSpan: STAGE_GRID_SPAN.TWO_BY_TWO,
      orderIndex: 0,
      targetUrl: 'https://github.com/minh',
      status: STAGE_BLOCK_STATUS.PUBLISHED,
      createdAt: '2026-12-01T10:00:00.000Z',
    };
    expect(StageBlockDtoSchema.safeParse(block).success).toBe(true);

    const profile = {
      id: 'prf_01',
      ownerId: 'usr_01',
      handle: 'minh-design',
      displayName: 'Minh Nguyen',
      bio: null,
      hideFooterBadge: false,
      ogPosterR2Key: 'og-posters/prf_01/abc.webp',
      ogPosterUrl: '/media/og-posters/prf_01/abc.webp',
      status: STAGE_PROFILE_STATUS.PUBLISHED,
      viewCount: 10,
      blocks: [block],
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:05:00.000Z',
    };
    expect(StageProfileDtoSchema.safeParse(profile).success).toBe(true);

    const sceneItem = {
      sceneId: 'scn_01',
      title: 'Hero Card',
      presetId: 'preset_3d_tilt',
      status: SCENE_STATUS.PUBLISHED,
      remixCount: 2,
      posterUrl: '/media/posters/scn_01/abc.webp',
    };
    expect(MyStageProfileSceneItemSchema.safeParse(sceneItem).success).toBe(true);

    expect(
      MyStageProfileResponseSchema.safeParse({
        profile,
        profileViews: 10,
        scenes: [sceneItem],
      }).success,
    ).toBe(true);

    expect(
      MyStageProfileResponseSchema.safeParse({
        profile: null,
        profileViews: 0,
        scenes: [],
      }).success,
    ).toBe(true);
  });
});
