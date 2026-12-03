import { describe, expect, it } from 'vitest';
import { AppError, ERROR_CODE } from '@api/shared/errors/AppError.js';
import {
  evaluateStageProfilePolicy,
  type EvaluateStageProfilePolicyInput,
} from './evaluateStageProfilePolicy.js';

function makeScenes(
  ownerId = 'usr_a',
  statuses: readonly ('draft' | 'published' | 'archived_by_downgrade' | 'suspended')[] = [
    'published',
    'published',
    'published',
    'published',
  ],
  presetTier: 'free' | 'pro' = 'free',
): EvaluateStageProfilePolicyInput['scenesById'] {
  return new Map(
    statuses.map((status, index) => [
      `scn_${index + 1}`,
      { id: `scn_${index + 1}`, ownerId, status, presetTier },
    ]),
  );
}

function makeBlocks(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    sceneId: `scn_${index + 1}`,
    gridSpan: '1x1' as const,
    orderIndex: count - index,
    targetUrl: null,
  }));
}

function buildInput(
  overrides: Partial<EvaluateStageProfilePolicyInput> = {},
): EvaluateStageProfilePolicyInput {
  return {
    actorUserId: 'usr_a',
    subscriptionPlan: 'free',
    targetStatus: 'published',
    hideFooterBadge: false,
    maxActiveStageBlocks: 3,
    existingProfile: null,
    hasOgPoster: true,
    blocks: makeBlocks(2),
    scenesById: makeScenes(),
    ...overrides,
  };
}

function expectAppError(fn: () => unknown, code: string, httpStatus: number) {
  try {
    fn();
    expect.unreachable(`Kỳ vọng ném AppError ${code}`);
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe(code);
    expect((error as AppError).httpStatus).toBe(httpStatus);
  }
}

describe('evaluateStageProfilePolicy (SPEC-007, BR-012..BR-014, BR-029, BR-031, TC-022, TC-047)', () => {
  it('TC-022: chặn thành viên free gửi 4 khối khi maxActiveStageBlocks = 3 và chưa có bảo lưu', () => {
    expectAppError(
      () => evaluateStageProfilePolicy(buildInput({ blocks: makeBlocks(4), maxActiveStageBlocks: 3 })),
      ERROR_CODE.ERR_STAGE_BLOCK_QUOTA_EXCEEDED,
      403,
    );
  });

  it('TC-047: bảo lưu grandfathered cho 3 khối published khi trần hạ xuống 2, chặn khối thứ 4 và không tính archived_by_downgrade', () => {
    const existingWith3Published = {
      status: 'published' as const,
      blocks: [
        { status: 'published' as const },
        { status: 'published' as const },
        { status: 'published' as const },
      ],
    };

    const preserved = evaluateStageProfilePolicy(
      buildInput({
        maxActiveStageBlocks: 2,
        existingProfile: existingWith3Published,
        blocks: makeBlocks(3),
      }),
    );
    expect(preserved.effectiveMaxBlocks).toBe(3);
    expect(preserved.normalizedBlocks.map((b) => b.orderIndex)).toEqual([1, 2, 3]);

    expectAppError(
      () =>
        evaluateStageProfilePolicy(
          buildInput({
            maxActiveStageBlocks: 2,
            existingProfile: existingWith3Published,
            blocks: makeBlocks(4),
          }),
        ),
      ERROR_CODE.ERR_STAGE_BLOCK_QUOTA_EXCEEDED,
      403,
    );

    // Khối archived_by_downgrade KHÔNG được tính vào hạn mức bảo lưu.
    const existingWithArchived = {
      status: 'published' as const,
      blocks: [
        { status: 'published' as const },
        { status: 'published' as const },
        { status: 'archived_by_downgrade' as const },
      ],
    };
    expectAppError(
      () =>
        evaluateStageProfilePolicy(
          buildInput({
            maxActiveStageBlocks: 2,
            existingProfile: existingWithArchived,
            blocks: makeBlocks(3),
          }),
        ),
      ERROR_CODE.ERR_STAGE_BLOCK_QUOTA_EXCEEDED,
      403,
    );
  });

  it('cho phép gói pro lưu 4 khối, giữ hideFooterBadge = true cho pro và ép false cho free (BR-031)', () => {
    const proDecision = evaluateStageProfilePolicy(
      buildInput({
        subscriptionPlan: 'pro',
        maxActiveStageBlocks: 100,
        hideFooterBadge: true,
        blocks: makeBlocks(4),
      }),
    );
    expect(proDecision.effectiveHideFooterBadge).toBe(true);
    expect(proDecision.normalizedBlocks).toHaveLength(4);

    const freeDecision = evaluateStageProfilePolicy(
      buildInput({
        subscriptionPlan: 'free',
        hideFooterBadge: true,
        blocks: makeBlocks(2),
      }),
    );
    expect(freeDecision.effectiveHideFooterBadge).toBe(false);
  });

  it('chặn công bố hồ sơ rỗng (422), hồ sơ suspended (403) và trùng sceneId (400)', () => {
    expectAppError(
      () => evaluateStageProfilePolicy(buildInput({ targetStatus: 'published', blocks: [] })),
      ERROR_CODE.ERR_EMPTY_PUBLISHED_STAGE,
      422,
    );

    expectAppError(
      () => evaluateStageProfilePolicy(buildInput({ targetStatus: 'published', hasOgPoster: false })),
      ERROR_CODE.ERR_POSTER_REQUIRED,
      422,
    );

    const draftNoPoster = evaluateStageProfilePolicy(
      buildInput({ targetStatus: 'draft', hasOgPoster: false, blocks: [] }),
    );
    expect(draftNoPoster.nextStatus).toBe('draft');
    expect(draftNoPoster.normalizedBlocks).toHaveLength(0);

    expectAppError(
      () => evaluateStageProfilePolicy(buildInput({ existingProfile: { status: 'suspended', blocks: [] } })),
      ERROR_CODE.ERR_RESOURCE_SUSPENDED,
      403,
    );

    expectAppError(
      () =>
        evaluateStageProfilePolicy(
          buildInput({
            blocks: [
              { sceneId: 'scn_1', gridSpan: '1x1', orderIndex: 0, targetUrl: null },
              { sceneId: 'scn_1', gridSpan: '2x1', orderIndex: 1, targetUrl: null },
            ],
          }),
        ),
      ERROR_CODE.ERR_BAD_REQUEST,
      400,
    );
  });

  it('kiểm tra đầy đủ tồn tại, quyền sở hữu và trạng thái từng scene trong blocks', () => {
    expectAppError(
      () => evaluateStageProfilePolicy(buildInput({ scenesById: new Map() })),
      ERROR_CODE.ERR_SCENE_NOT_FOUND,
      404,
    );

    expectAppError(
      () => evaluateStageProfilePolicy(buildInput({ scenesById: makeScenes('usr_other') })),
      ERROR_CODE.ERR_FORBIDDEN_NOT_OWNER,
      403,
    );

    expectAppError(
      () =>
        evaluateStageProfilePolicy(
          buildInput({ scenesById: makeScenes('usr_a', ['published', 'suspended']) }),
        ),
      ERROR_CODE.ERR_RESOURCE_SUSPENDED,
      403,
    );

    expectAppError(
      () =>
        evaluateStageProfilePolicy(
          buildInput({ scenesById: makeScenes('usr_a', ['published', 'archived_by_downgrade']) }),
        ),
      ERROR_CODE.ERR_PRO_PLAN_REQUIRED,
      403,
    );

    expectAppError(
      () =>
        evaluateStageProfilePolicy(buildInput({ scenesById: makeScenes('usr_a', ['published', 'draft']) })),
      ERROR_CODE.ERR_INVALID_SCENE_PARAMETER,
      422,
    );

    // BR-015: chặn thành viên free gắn scene published dùng mẫu pro.
    expectAppError(
      () =>
        evaluateStageProfilePolicy(
          buildInput({
            subscriptionPlan: 'free',
            scenesById: makeScenes('usr_a', ['published', 'published'], 'pro'),
          }),
        ),
      ERROR_CODE.ERR_PRO_PLAN_REQUIRED,
      403,
    );

    const proWithProPreset = evaluateStageProfilePolicy(
      buildInput({
        subscriptionPlan: 'pro',
        scenesById: makeScenes('usr_a', ['published', 'published'], 'pro'),
      }),
    );
    expect(proWithProPreset.normalizedBlocks).toHaveLength(2);
  });
});
