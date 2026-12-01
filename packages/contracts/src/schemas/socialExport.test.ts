import { describe, expect, it } from 'vitest';
import { CORNER_SIGNATURE_MODE, ERROR_CODE, SOCIAL_ASPECT_RATIO, SOCIAL_EXPORT_SCALE } from '../index.js';
import { MAX_CUSTOM_HANDLE_LENGTH, validateCustomSignatureHandle } from './signatureHandle.js';
import {
  AuthorizeSocialExportBodySchema,
  AuthorizeSocialExportResponseSchema,
  CommitSocialExportBodySchema,
  CommitSocialExportResponseSchema,
} from './socialExport.js';

describe('validateCustomSignatureHandle và lược đồ SocialExport (E2-S3-T1)', () => {
  it('chuẩn hóa và chấp nhận chữ ký cá nhân hợp lệ (TC-016)', () => {
    expect(validateCustomSignatureHandle('  @minh.design  ')).toEqual({
      ok: true,
      handle: '@minh.design',
    });
  });

  it('từ chối chữ ký rỗng, quá 32 ký tự, mạo danh VibeStage, ký tự ẩn và tên miền cấm (TC-016, BR-027)', () => {
    const invalidInputs = [
      '',
      '   ',
      'a'.repeat(MAX_CUSTOM_HANDLE_LENGTH + 1),
      'VibeStage Official',
      'VіbeStage',
      '\u200B@minh',
      'https://evil.com',
      'bit.ly/promo',
    ];

    for (const raw of invalidInputs) {
      const result = validateCustomSignatureHandle(raw);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errorCode).toBe(ERROR_CODE.ERR_INVALID_SIGNATURE_HANDLE);
      }
    }
  });

  it('cho phép slideCount vượt biên và customHandle không hợp lệ đi qua tầng Zod để domain trả 422 (TC-015, TC-016)', () => {
    const parsedSlides = AuthorizeSocialExportBodySchema.safeParse({
      presetId: 'preset_3d_tilt',
      aspectRatio: SOCIAL_ASPECT_RATIO.PORTRAIT,
      scale: SOCIAL_EXPORT_SCALE.ONE_X,
      slideCount: 12,
      signature: {
        mode: CORNER_SIGNATURE_MODE.CUSTOM_HANDLE,
        customHandle: 'VibeStage Official',
      },
    });
    expect(parsedSlides.success).toBe(true);

    const parsedZero = AuthorizeSocialExportBodySchema.safeParse({
      presetId: 'preset_3d_tilt',
      slides: [],
    });
    expect(parsedZero.success).toBe(true);
  });

  it('từ chối payload sai kiểu dữ liệu giao thức ở Authorize và Commit', () => {
    expect(
      AuthorizeSocialExportBodySchema.safeParse({
        presetId: '',
        aspectRatio: '9:16',
      }).success,
    ).toBe(false);

    expect(
      AuthorizeSocialExportBodySchema.safeParse({
        presetId: 'preset_3d_tilt',
        slideCount: 1.5,
      }).success,
    ).toBe(false);

    expect(CommitSocialExportBodySchema.safeParse({ exportToken: '' }).success).toBe(false);
    expect(CommitSocialExportBodySchema.safeParse({ exportToken: 'a'.repeat(2049) }).success).toBe(false);

    // [LOW-E2-01] Trần thô chống DoS Zod trong khi vẫn giữ 422 cho TC-015/TC-016.
    expect(AuthorizeSocialExportBodySchema.safeParse({ presetId: 'p'.repeat(129) }).success).toBe(false);
    expect(
      AuthorizeSocialExportBodySchema.safeParse({
        presetId: 'preset_3d_tilt',
        slides: Array.from({ length: 101 }, () => ({ headline: 'Hi' })),
      }).success,
    ).toBe(false);
    expect(
      AuthorizeSocialExportBodySchema.safeParse({
        presetId: 'preset_3d_tilt',
        signature: { mode: CORNER_SIGNATURE_MODE.CUSTOM_HANDLE, customHandle: 'x'.repeat(513) },
      }).success,
    ).toBe(false);
  });

  it('xác thực đúng định dạng DTO phản hồi của Authorize và Commit', () => {
    const authRes = AuthorizeSocialExportResponseSchema.parse({
      exportToken: 'payload.sig',
      expiresAt: '2026-11-30T00:05:00.000Z',
      effectiveSignature: {
        mode: CORNER_SIGNATURE_MODE.PLATFORM_BADGE,
        customHandle: null,
      },
      resolutionPx: { width: 1080, height: 1350 },
      remainingDailyQuota: 1,
    });
    expect(authRes.resolutionPx).toEqual({ width: 1080, height: 1350 });

    const commitRes = CommitSocialExportResponseSchema.parse({
      committed: true,
      idempotentReplay: false,
      remainingDailyQuota: 0,
    });
    expect(commitRes.committed).toBe(true);
  });
});
