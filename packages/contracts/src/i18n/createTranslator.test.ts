import { describe, expect, it } from 'vitest';
import { ERROR_CODE, type ErrorCode } from '../enums/errorCode.js';
import { createNamespaceTranslator, interpolateMessage, translateErrorCode } from './createTranslator.js';
import { EN_BUILDER_MESSAGES } from './en/builder.js';
import { EN_COMMON_MESSAGES } from './en/common.js';
import { EN_ERROR_MESSAGES } from './en/errors.js';
import { EN_STAGE_MESSAGES } from './en/stage.js';
import { EN_STUDIO_MESSAGES } from './en/studio.js';

describe('i18n dictionaries & createTranslator (SPEC-016, BR-048, TC-044)', () => {
  it('phủ đủ 35/35 mã lỗi trong ERROR_CODE và toàn bộ 5 namespace không chứa chuỗi rỗng', () => {
    const allErrorCodes = Object.values(ERROR_CODE) as ErrorCode[];
    expect(allErrorCodes).toHaveLength(35);
    expect(Object.keys(EN_ERROR_MESSAGES).sort()).toEqual([...allErrorCodes].sort());

    for (const dict of [
      EN_ERROR_MESSAGES,
      EN_COMMON_MESSAGES,
      EN_STAGE_MESSAGES,
      EN_BUILDER_MESSAGES,
      EN_STUDIO_MESSAGES,
    ]) {
      const entries = Object.entries(dict);
      expect(entries.length).toBeGreaterThan(0);
      for (const [, value] of entries) {
        expect(typeof value).toBe('string');
        expect(value.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('TC-044: createNamespaceTranslator dùng bản dịch theo locale khi có và tự lùi về en khi khuyết khóa hoặc rỗng, không trả khóa thô', () => {
    const tEn = createNamespaceTranslator(EN_STAGE_MESSAGES, { locale: 'en' });
    expect(tEn('remixButton')).toBe('Remix');
    expect(tEn('remixAriaLabel', { title: 'Glass Card' })).toBe('Remix Glass Card');

    const tVi = createNamespaceTranslator(EN_STAGE_MESSAGES, {
      locale: 'vi',
      localeMessages: {
        remixButton: 'Nhân bản',
        remixingButton: '   ',
      },
    });
    expect(tVi('remixButton')).toBe('Nhân bản');
    // Khóa chỉ có khoảng trắng hoặc chưa dịch đều phải lùi về tiếng Anh chuẩn, tuyệt đối không trả khóa thô.
    expect(tVi('remixingButton')).toBe(EN_STAGE_MESSAGES.remixingButton);
    expect(tVi('stageUnavailableTitle')).toBe(EN_STAGE_MESSAGES.stageUnavailableTitle);
    expect(tVi('stageUnavailableTitle')).not.toBe('stageUnavailableTitle');

    // Khóa runtime kế thừa Object.prototype ('toString'/'constructor') không gây TypeError và không trả rỗng.
    for (const badKey of ['toString', 'constructor', '__proto__']) {
      const out = tEn(badKey as never);
      expect(typeof out).toBe('string');
      expect(out.trim().length).toBeGreaterThan(0);
      expect(out).not.toBe(badKey);
    }
  });

  it('interpolateMessage thay đúng tham số an toàn, chặn prototype pollution và không xuất NaN/undefined', () => {
    expect(
      interpolateMessage('{active}/{max} blocks used on {plan} plan', { active: 3, max: 3, plan: 'Free' }),
    ).toBe('3/3 blocks used on Free plan');
    expect(interpolateMessage('Keep {missing} and {toString} and {constructor}', { active: 1 })).toBe(
      'Keep {missing} and {toString} and {constructor}',
    );
    expect(
      interpolateMessage('Count {n} and {u}', {
        n: Number.NaN,
        u: undefined as unknown as string,
      }),
    ).toBe('Count {n} and {u}');
  });

  it('translateErrorCode khớp nguyên văn 04-sdd.md §4.1-4.2, hỗ trợ fallback về en và xử lý an toàn mã lạ/kế thừa prototype', () => {
    expect(EN_ERROR_MESSAGES.ERR_DAILY_QUOTA_EXCEEDED).toContain('00:00 UTC');
    expect(EN_ERROR_MESSAGES.ERR_DELETE_CONFIRMATION_MISMATCH).toContain('DELETE');
    expect(EN_ERROR_MESSAGES.ERR_HANDLE_REVOKED).toBe(
      'This handle was revoked after a verified complaint. Please choose another.',
    );
    expect(EN_ERROR_MESSAGES.ERR_SCHEMA_MIGRATION_MISSING).toBe('Scene configuration could not be upgraded.');
    expect(translateErrorCode(ERROR_CODE.ERR_HANDLE_RESERVED_OR_TAKEN)).toBe(
      EN_ERROR_MESSAGES.ERR_HANDLE_RESERVED_OR_TAKEN,
    );
    expect(
      translateErrorCode(ERROR_CODE.ERR_REMIX_DISABLED, {
        locale: 'vi',
        localeOverrides: { ERR_REMIX_DISABLED: 'Tác giả đã tắt quyền nhân bản cho cảnh này.' },
      }),
    ).toBe('Tác giả đã tắt quyền nhân bản cho cảnh này.');
    expect(
      translateErrorCode(ERROR_CODE.ERR_PRO_PLAN_REQUIRED, {
        locale: 'vi',
        localeOverrides: { ERR_REMIX_DISABLED: 'Chỉ dịch 1 mã' },
      }),
    ).toBe(EN_ERROR_MESSAGES.ERR_PRO_PLAN_REQUIRED);

    expect(translateErrorCode('ERR_UNKNOWN_FUTURE_CODE')).toBe(EN_ERROR_MESSAGES.ERR_INTERNAL);
    expect(translateErrorCode('toString')).toBe(EN_ERROR_MESSAGES.ERR_INTERNAL);
    expect(translateErrorCode('ERR_UNKNOWN_FUTURE_CODE', { fallbackMessage: 'Custom fallback.' })).toBe(
      'Custom fallback.',
    );
  });
});
