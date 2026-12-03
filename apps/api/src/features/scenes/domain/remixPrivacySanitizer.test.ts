import { describe, expect, it } from 'vitest';
import { AppError, ERROR_CODE } from '@api/shared/errors/AppError.js';
import {
  evaluateRemixEligibility,
  sanitizeParametersForRemix,
  type EvaluateRemixEligibilityInput,
  type RemixParameterGroup,
} from './remixPrivacySanitizer.js';

const FLIP_AND_TILT_GROUPS: readonly RemixParameterGroup[] = [
  {
    key: 'copy',
    parameters: [
      { key: 'headline', type: 'string', defaultValue: 'Design Engineer & Creative Builder' },
      { key: 'roleTag', type: 'string', defaultValue: 'AVAILABLE FOR Q4 PROJECTS' },
      { key: 'backQuote', type: 'string', defaultValue: 'Crafted in VibeStage' },
    ],
  },
  {
    key: 'media',
    parameters: [{ key: 'avatarAsset', type: 'media_asset', defaultValue: '' }],
  },
  {
    key: 'style',
    parameters: [
      { key: 'accentColor', type: 'color', defaultValue: '#FF5500' },
      { key: 'tiltDepth', type: 'number', defaultValue: 0.75, min: 0, max: 1 },
      { key: 'enableGloss', type: 'boolean', defaultValue: true },
    ],
  },
];

function makeEligibilityInput(
  overrides: Partial<EvaluateRemixEligibilityInput> = {},
): EvaluateRemixEligibilityInput {
  return {
    sceneStatus: 'published',
    allowRemix: true,
    sourceOwnerPlan: 'free',
    sourceOwnerAccountStatus: 'active',
    presetStatus: 'active',
    presetTier: 'free',
    presetLicenseVerified: true,
    actorPlan: 'free',
    ...overrides,
  };
}

describe('remixPrivacySanitizer (SPEC-009, BR-006, BR-032..035, BR-052, TC-027..029)', () => {
  it('TC-027: xóa 100% chuỗi riêng tư & media_asset về defaultValue, giữ nguyên color/number/boolean hợp lệ và loại khóa lạ', () => {
    const polluted = JSON.parse(
      '{"headline":"Minh Private Phone 0909","roleTag":"Secret Startup","backQuote":"Email minh@private.vn","avatarAsset":"media/usr_a/selfie.webp","accentColor":"#00CC88","tiltDepth":0.42,"enableGloss":false,"injectedKey":"hack","__proto__":{"polluted":true},"constructor":"bad"}',
    ) as Record<string, unknown>;

    const clean = sanitizeParametersForRemix(polluted, FLIP_AND_TILT_GROUPS);

    expect(clean).toEqual({
      headline: 'Design Engineer & Creative Builder',
      roleTag: 'AVAILABLE FOR Q4 PROJECTS',
      backQuote: 'Crafted in VibeStage',
      avatarAsset: '',
      accentColor: '#00CC88',
      tiltDepth: 0.42,
      enableGloss: false,
    });
    expect(Object.prototype.hasOwnProperty.call(clean, 'injectedKey')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(clean, '__proto__')).toBe(false);
    expect(({} as { polluted?: unknown }).polluted).toBeUndefined();
  });

  it('lùi về defaultValue khi tham số phong cách sai kiểu, mã màu không hợp lệ hoặc số ngoài biên [min, max], và chuẩn hóa -0 thành 0', () => {
    const clean = sanitizeParametersForRemix(
      {
        accentColor: 'not-a-hex',
        tiltDepth: 99,
        enableGloss: 'yes',
      },
      FLIP_AND_TILT_GROUPS,
    );

    expect(clean).toMatchObject({
      accentColor: '#FF5500',
      tiltDepth: 0.75,
      enableGloss: true,
    });

    const negZeroClean = sanitizeParametersForRemix({ tiltDepth: -0 }, FLIP_AND_TILT_GROUPS);
    expect(Object.is(negZeroClean.tiltDepth, 0)).toBe(true);
  });

  it('TC-028 & BR-032: chặn 403 ERR_REMIX_DISABLED khi tác giả Pro tắt allowRemix, nhưng vẫn cho phép nếu tác giả Free', () => {
    expect(() =>
      evaluateRemixEligibility(makeEligibilityInput({ sourceOwnerPlan: 'pro', allowRemix: false })),
    ).toThrowError(AppError);

    try {
      evaluateRemixEligibility(makeEligibilityInput({ sourceOwnerPlan: 'pro', allowRemix: false }));
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).httpStatus).toBe(403);
      expect((error as AppError).code).toBe(ERROR_CODE.ERR_REMIX_DISABLED);
    }

    // Theo BR-032: tài khoản Free không có quyền tắt remix kể cả khi cờ DB bị đặt false.
    expect(
      evaluateRemixEligibility(makeEligibilityInput({ sourceOwnerPlan: 'free', allowRemix: false })),
    ).toEqual({ requiresProToSave: false });
  });

  it('BR-006: chặn 409 ERR_PRESET_DEPRECATED khi cảnh gốc dùng mẫu đã ngừng phát hành', () => {
    try {
      evaluateRemixEligibility(makeEligibilityInput({ presetStatus: 'deprecated' }));
      expect.unreachable('Phải ném 409 ERR_PRESET_DEPRECATED');
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).httpStatus).toBe(409);
      expect((error as AppError).code).toBe(ERROR_CODE.ERR_PRESET_DEPRECATED);
    }
  });

  it('BR-052: trả 404 ERR_SCENE_NOT_FOUND cho nguồn null, draft, suspended, archived, chủ bị khóa hoặc mẫu chưa kiểm duyệt', () => {
    const hiddenCases: readonly (EvaluateRemixEligibilityInput | null)[] = [
      null,
      makeEligibilityInput({ sceneStatus: 'draft' }),
      makeEligibilityInput({ sceneStatus: 'suspended' }),
      makeEligibilityInput({ sceneStatus: 'archived_by_downgrade' }),
      makeEligibilityInput({ sourceOwnerAccountStatus: 'suspended' }),
      makeEligibilityInput({ presetLicenseVerified: false }),
      makeEligibilityInput({ presetStatus: 'draft' }),
      makeEligibilityInput({ sourceOwnerPlan: 'free', presetTier: 'pro', allowRemix: true }),
      makeEligibilityInput({ sourceOwnerPlan: 'free', presetTier: 'pro', allowRemix: false }),
    ];

    for (const candidate of hiddenCases) {
      try {
        evaluateRemixEligibility(candidate);
        expect.unreachable('Phải ném 404 ERR_SCENE_NOT_FOUND');
      } catch (error) {
        expect(error).toBeInstanceOf(AppError);
        expect((error as AppError).httpStatus).toBe(404);
        expect((error as AppError).code).toBe(ERROR_CODE.ERR_SCENE_NOT_FOUND);
      }
    }
  });

  it('TC-029 & BR-035: đặt requiresProToSave = true khi Free remix mẫu Pro và false khi Pro remix mẫu Pro', () => {
    expect(
      evaluateRemixEligibility(
        makeEligibilityInput({ sourceOwnerPlan: 'pro', presetTier: 'pro', actorPlan: 'free' }),
      ),
    ).toEqual({
      requiresProToSave: true,
    });
    expect(
      evaluateRemixEligibility(
        makeEligibilityInput({ sourceOwnerPlan: 'pro', presetTier: 'pro', actorPlan: 'pro' }),
      ),
    ).toEqual({
      requiresProToSave: false,
    });
  });
});
