import { describe, expect, it } from 'vitest';
import {
  computeStageBlockQuota,
  createInitialBuilderDraft,
  mapStageProfileErrorToFields,
} from './stageBuilderState.js';

describe('stageBuilderState domain (SPEC-007, BR-012..014, BR-031, DC §5 S4)', () => {
  it('tạo draft mặc định rỗng khi chưa có hồ sơ và lọc đúng khối published theo orderIndex khi đã có hồ sơ', () => {
    const fresh = createInitialBuilderDraft(null, '  Minh Nguyen  ');
    expect(fresh).toEqual({
      handle: '',
      displayName: 'Minh Nguyen',
      bio: '',
      hideFooterBadge: false,
      blocks: [],
    });

    const existing = createInitialBuilderDraft(
      {
        handle: 'minh-design',
        displayName: 'Minh Tran',
        bio: '3D Creative',
        hideFooterBadge: true,
        blocks: [
          {
            sceneId: 'scn_2',
            gridSpan: '1x1',
            orderIndex: 2,
            targetUrl: null,
            status: 'published',
          },
          {
            sceneId: 'scn_arch',
            gridSpan: '2x2',
            orderIndex: 1,
            targetUrl: 'https://github.com/minh',
            status: 'archived_by_downgrade',
          },
          {
            sceneId: 'scn_1',
            gridSpan: '2x1',
            orderIndex: 0,
            targetUrl: 'https://github.com/minh',
            status: 'published',
          },
        ],
      },
      'Fallback',
    );
    expect(existing.handle).toBe('minh-design');
    expect(existing.blocks).toEqual([
      { sceneId: 'scn_1', gridSpan: '2x1', orderIndex: 0, targetUrl: 'https://github.com/minh' },
      { sceneId: 'scn_2', gridSpan: '1x1', orderIndex: 2, targetUrl: '' },
    ]);
  });

  it('tính hạn mức khối chính xác cho gói free (3), bảo lưu grandfathered và gói pro (100)', () => {
    expect(computeStageBlockQuota('free', 2, 2)).toEqual({
      baseLimit: 3,
      effectiveMax: 3,
      activeCount: 2,
      remainingSlots: 1,
      isGrandfathered: false,
      isAtLimit: false,
      isOverLimit: false,
    });

    // Khi đang có 4 khối published vượt trần free = 3 -> bảo lưu grandfathered = 4.
    expect(computeStageBlockQuota('free', 4, 4)).toEqual({
      baseLimit: 3,
      effectiveMax: 4,
      activeCount: 4,
      remainingSlots: 0,
      isGrandfathered: true,
      isAtLimit: true,
      isOverLimit: false,
    });

    expect(computeStageBlockQuota('free', 3, 4).isOverLimit).toBe(true);
    expect(computeStageBlockQuota('pro', 10, 15)).toMatchObject({
      baseLimit: 100,
      effectiveMax: 100,
      remainingSlots: 85,
      isGrandfathered: false,
      isAtLimit: false,
      isOverLimit: false,
    });
  });

  it('ánh xạ đầy đủ mã lỗi API ERR_* vào đúng trường form/handle/blocks', () => {
    expect(mapStageProfileErrorToFields('ERR_HANDLE_REVOKED', 'fallback').handle).toContain(
      'ERR_HANDLE_REVOKED',
    );
    expect(mapStageProfileErrorToFields('ERR_HANDLE_RESERVED_OR_TAKEN', 'fallback').handle).toContain(
      'ERR_HANDLE_RESERVED_OR_TAKEN',
    );
    expect(mapStageProfileErrorToFields('ERR_UNSAFE_TARGET_URL', 'fallback').blocks).toContain(
      'ERR_UNSAFE_TARGET_URL',
    );
    expect(mapStageProfileErrorToFields('ERR_STAGE_BLOCK_QUOTA_EXCEEDED', 'fallback').blocks).toContain(
      'ERR_STAGE_BLOCK_QUOTA_EXCEEDED',
    );
    expect(mapStageProfileErrorToFields('ERR_EMPTY_PUBLISHED_STAGE', 'fallback').blocks).toContain(
      'ERR_EMPTY_PUBLISHED_STAGE',
    );
    expect(mapStageProfileErrorToFields('ERR_PRO_PLAN_REQUIRED', 'fallback').blocks).toContain(
      'ERR_PRO_PLAN_REQUIRED',
    );
    expect(mapStageProfileErrorToFields('ERR_INVALID_SCENE_PARAMETER', 'fallback').blocks).toContain(
      'ERR_INVALID_SCENE_PARAMETER',
    );
    expect(mapStageProfileErrorToFields('ERR_SCENE_NOT_FOUND', 'fallback').blocks).toContain(
      'ERR_SCENE_NOT_FOUND',
    );
    expect(mapStageProfileErrorToFields('ERR_FORBIDDEN_NOT_OWNER', 'fallback').blocks).toContain(
      'ERR_FORBIDDEN_NOT_OWNER',
    );
    expect(mapStageProfileErrorToFields('ERR_RESOURCE_SUSPENDED', 'fallback').form).toContain(
      'ERR_RESOURCE_SUSPENDED',
    );
    expect(mapStageProfileErrorToFields('ERR_INTERNAL', 'Server down').form).toBe('Server down');
  });
});
