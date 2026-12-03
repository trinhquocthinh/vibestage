import { describe, expect, it } from 'vitest';
import { ERROR_CODE } from '../enums/errorCode.js';
import { RESERVED_STAGE_HANDLES, STAGE_HANDLE_PATTERN, validateStageHandle } from './stageHandle.js';

describe('validateStageHandle (SPEC-007, BR-028, TC-020, TC-021)', () => {
  it('chấp nhận handle hợp lệ và chuẩn hóa về chữ thường, cắt khoảng trắng hai đầu (TC-020)', () => {
    expect(validateStageHandle('minh-design')).toEqual({ ok: true, handle: 'minh-design' });
    expect(validateStageHandle('  Minh-Design  ')).toEqual({ ok: true, handle: 'minh-design' });
    expect(validateStageHandle('abc')).toEqual({ ok: true, handle: 'abc' });
    expect(validateStageHandle('a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5')).toEqual({
      ok: true,
      handle: 'a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5',
    });
    expect(STAGE_HANDLE_PATTERN.test('minh-design')).toBe(true);
  });

  it('từ chối toàn bộ 24 từ khóa dự trữ không phân biệt chữ hoa/thường bằng ERR_HANDLE_RESERVED_OR_TAKEN (TC-021)', () => {
    const specKeywords = [
      'admin',
      'api',
      'auth',
      'studio',
      'explore',
      'pricing',
      'login',
      'signup',
      'settings',
      'terms',
      'privacy',
      'report',
      'embed',
      'assets',
      'static',
    ];
    const appRouteKeywords = [
      'stages',
      'builder',
      'embeds',
      'media',
      'onboarding',
      'status',
      'health',
      'webhooks',
      'vibestage',
    ];
    const allReserved = [...specKeywords, ...appRouteKeywords];

    expect(RESERVED_STAGE_HANDLES.size).toBe(24);
    expect(validateStageHandle('Studio')).toMatchObject({
      ok: false,
      errorCode: ERROR_CODE.ERR_HANDLE_RESERVED_OR_TAKEN,
    });

    for (const keyword of allReserved) {
      expect(RESERVED_STAGE_HANDLES.has(keyword)).toBe(true);
      const upperResult = validateStageHandle(keyword.toUpperCase());
      expect(upperResult.ok).toBe(false);
      if (!upperResult.ok) {
        expect(upperResult.errorCode).toBe(ERROR_CODE.ERR_HANDLE_RESERVED_OR_TAKEN);
        expect(upperResult.reason.length).toBeGreaterThan(0);
      }
    }
  });

  it('từ chối handle sai độ dài hoặc sai định dạng ký tự biên (BR-028)', () => {
    const invalidHandles = [
      '',
      '   ',
      'ab',
      'a'.repeat(31),
      '-abc',
      'abc-',
      '-abc-',
      'minh_design',
      'minh.design',
      'minh design',
      'minh@design',
      'minh-thiết-kế',
    ];

    for (const handle of invalidHandles) {
      const result = validateStageHandle(handle);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errorCode).toBe(ERROR_CODE.ERR_HANDLE_RESERVED_OR_TAKEN);
      }
    }
  });

  it('chặn ký tự ẩn, ký tự điều khiển Unicode và khoảng trắng vô hình', () => {
    const obfuscatedHandles = [
      'minh\u200bdesign',
      'minh\ufeffdesign',
      'minh\u0000design',
      'minh\ndesign',
      'minh\u034fdesign',
      'minh\u2800design',
      'minh\u3164design',
      'stu\u200bdio',
      '\u212aevin',
      'minh\u2028design',
      'minh\u2029design',
    ];

    for (const handle of obfuscatedHandles) {
      const result = validateStageHandle(handle);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errorCode).toBe(ERROR_CODE.ERR_HANDLE_RESERVED_OR_TAKEN);
      }
    }
  });

  it('từ chối mọi handle bắt đầu bằng tiền tố hệ thống revoked- mà vẫn giữ đúng 24 từ khóa dự trữ (BR-053, TC-072)', () => {
    expect(RESERVED_STAGE_HANDLES.size).toBe(24);
    for (const handle of ['revoked-nike', 'REVOKED-stripe', 'revoked-ab12cd34']) {
      const result = validateStageHandle(handle);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errorCode).toBe(ERROR_CODE.ERR_HANDLE_RESERVED_OR_TAKEN);
      }
    }
  });
});
