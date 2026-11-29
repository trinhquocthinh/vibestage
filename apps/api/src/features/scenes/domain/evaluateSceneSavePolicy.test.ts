import { ERROR_CODE } from '@vibestage/contracts';
import { describe, expect, it } from 'vitest';
import { AppError } from '@api/shared/errors/AppError.js';
import { evaluateSceneSavePolicy, type EvaluateSceneSavePolicyInput } from './evaluateSceneSavePolicy.js';

function createBaseInput(
  overrides: Partial<EvaluateSceneSavePolicyInput> = {},
): EvaluateSceneSavePolicyInput {
  return {
    mode: 'create',
    actorId: 'usr_owner',
    actorPlan: 'free',
    presetStatus: 'active',
    presetTier: 'free',
    presetLicenseVerified: true,
    targetStatus: 'draft',
    parametersChanged: true,
    hasNewPoster: false,
    hasExistingPoster: false,
    ...overrides,
  };
}

function expectAppError(fn: () => unknown, code: string, httpStatus: number): void {
  try {
    fn();
    expect.fail(`Kỳ vọng ném lỗi ${code} nhưng lại thành công.`);
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    const appError = error as AppError;
    expect(appError.code).toBe(code);
    expect(appError.httpStatus).toBe(httpStatus);
  }
}

describe('evaluateSceneSavePolicy (SPEC-006, BR-006, BR-008, BR-015, BR-018)', () => {
  it('cho phép thành viên free tạo cảnh nháp mới từ mẫu free đang hoạt động', () => {
    const decision = evaluateSceneSavePolicy(createBaseInput());
    expect(decision).toEqual({ requiresNewPoster: false, nextStatus: 'draft' });
  });

  it('TC-046 & BR-006: chặn tạo mới từ mẫu deprecated nhưng cho phép cập nhật cảnh đã lưu trước đó', () => {
    expectAppError(
      () => evaluateSceneSavePolicy(createBaseInput({ mode: 'create', presetStatus: 'deprecated' })),
      ERROR_CODE.ERR_PRESET_DEPRECATED,
      409,
    );

    const updateDecision = evaluateSceneSavePolicy(
      createBaseInput({
        mode: 'update',
        presetStatus: 'deprecated',
        existingScene: { ownerId: 'usr_owner', status: 'draft' },
      }),
    );
    expect(updateDecision).toEqual({ requiresNewPoster: false, nextStatus: 'draft' });
  });

  it('BR-004: từ chối tạo mới từ mẫu draft hoặc chưa xác thực bản quyền', () => {
    expectAppError(
      () => evaluateSceneSavePolicy(createBaseInput({ mode: 'create', presetStatus: 'draft' })),
      ERROR_CODE.ERR_PRESET_NOT_FOUND,
      404,
    );

    expectAppError(
      () => evaluateSceneSavePolicy(createBaseInput({ mode: 'create', presetLicenseVerified: false })),
      ERROR_CODE.ERR_PRESET_NOT_FOUND,
      404,
    );
  });

  it('TC-038 & BR-015: chặn tài khoản free lưu/công bố mẫu hạng pro, cho phép tài khoản pro', () => {
    expectAppError(
      () => evaluateSceneSavePolicy(createBaseInput({ actorPlan: 'free', presetTier: 'pro' })),
      ERROR_CODE.ERR_PRO_PLAN_REQUIRED,
      403,
    );

    const proDecision = evaluateSceneSavePolicy(createBaseInput({ actorPlan: 'pro', presetTier: 'pro' }));
    expect(proDecision).toEqual({ requiresNewPoster: false, nextStatus: 'draft' });
  });

  it('BR-018: chặn sửa cảnh của người khác bằng ERR_FORBIDDEN_NOT_OWNER và cảnh bị khóa bằng ERR_RESOURCE_SUSPENDED', () => {
    expectAppError(
      () =>
        evaluateSceneSavePolicy(
          createBaseInput({
            mode: 'update',
            actorId: 'usr_other',
            existingScene: { ownerId: 'usr_owner', status: 'draft' },
          }),
        ),
      ERROR_CODE.ERR_FORBIDDEN_NOT_OWNER,
      403,
    );

    expectAppError(
      () =>
        evaluateSceneSavePolicy(
          createBaseInput({
            mode: 'update',
            actorId: 'usr_owner',
            existingScene: { ownerId: 'usr_owner', status: 'suspended' },
          }),
        ),
      ERROR_CODE.ERR_RESOURCE_SUSPENDED,
      403,
    );
  });

  it('TC-018 & BR-008: bắt buộc đính kèm poster mới khi công bố hoặc đổi tham số của cảnh đang published', () => {
    // Chuyển từ draft -> published mà thiếu poster mới
    expectAppError(
      () =>
        evaluateSceneSavePolicy(
          createBaseInput({
            mode: 'update',
            targetStatus: 'published',
            hasNewPoster: false,
            hasExistingPoster: false,
            existingScene: { ownerId: 'usr_owner', status: 'draft' },
          }),
        ),
      ERROR_CODE.ERR_POSTER_REQUIRED,
      422,
    );

    // Đang published và đổi tham số nhưng thiếu poster mới
    expectAppError(
      () =>
        evaluateSceneSavePolicy(
          createBaseInput({
            mode: 'update',
            targetStatus: 'published',
            parametersChanged: true,
            hasNewPoster: false,
            hasExistingPoster: true,
            existingScene: { ownerId: 'usr_owner', status: 'published' },
          }),
        ),
      ERROR_CODE.ERR_POSTER_REQUIRED,
      422,
    );

    // Đang published, chỉ đổi tiêu đề (tham số không đổi) và đã có poster cũ -> hợp lệ
    const titleOnlyUpdate = evaluateSceneSavePolicy(
      createBaseInput({
        mode: 'update',
        targetStatus: 'published',
        parametersChanged: false,
        hasNewPoster: false,
        hasExistingPoster: true,
        existingScene: { ownerId: 'usr_owner', status: 'published' },
      }),
    );
    expect(titleOnlyUpdate).toEqual({ requiresNewPoster: false, nextStatus: 'published' });

    // Đang draft chuyển sang published có poster mới -> hợp lệ và yêu cầu lưu poster
    const publishWithPoster = evaluateSceneSavePolicy(
      createBaseInput({
        mode: 'update',
        targetStatus: 'published',
        parametersChanged: true,
        hasNewPoster: true,
        hasExistingPoster: false,
        existingScene: { ownerId: 'usr_owner', status: 'draft' },
      }),
    );
    expect(publishWithPoster).toEqual({ requiresNewPoster: true, nextStatus: 'published' });
  });
});
