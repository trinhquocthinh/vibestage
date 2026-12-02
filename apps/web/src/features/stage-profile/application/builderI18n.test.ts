import { EN_BUILDER_MESSAGES, EN_COMMON_MESSAGES, EN_ERROR_MESSAGES } from '@vibestage/contracts/i18n';
import { ERROR_CODE } from '@vibestage/contracts';
import { describe, expect, it } from 'vitest';
import { formatBuilderCodeError, getBuilderI18n, mapBuilderApiErrorToFields } from './builderI18n.js';

describe('builderI18n (SPEC-016, BR-048, TC-044 — S4 /builder)', () => {
  it('TC-044: getBuilderI18n dịch đúng namespace builder/common kèm nội suy và tự lùi về tiếng Anh chuẩn', () => {
    const en = getBuilderI18n('en');
    expect(en.locale).toBe('en');
    expect(en.tb('pageHeading')).toBe(EN_BUILDER_MESSAGES.pageHeading);
    expect(en.tb('planBlocksPill', { plan: 'FREE', active: 2, max: 3 })).toBe('FREE · 2/3 BLOCKS');
    expect(en.tc('copyLink')).toBe(EN_COMMON_MESSAGES.copyLink);

    const vi = getBuilderI18n('vi');
    expect(vi.locale).toBe('vi');
    expect(vi.tb('publishStage')).toBe(EN_BUILDER_MESSAGES.publishStage);
    expect(vi.tc('signOut')).toBe(EN_COMMON_MESSAGES.signOut);
  });

  it('formatBuilderCodeError dịch đúng mã ERR_* theo 04-sdd.md §4.1 và dùng fallback cho mã lạ', () => {
    expect(formatBuilderCodeError(ERROR_CODE.ERR_HANDLE_RESERVED_OR_TAKEN)).toBe(
      `${ERROR_CODE.ERR_HANDLE_RESERVED_OR_TAKEN} — ${EN_ERROR_MESSAGES.ERR_HANDLE_RESERVED_OR_TAKEN}`,
    );
    expect(formatBuilderCodeError(ERROR_CODE.ERR_UNSAFE_TARGET_URL)).toBe(
      `${ERROR_CODE.ERR_UNSAFE_TARGET_URL} — ${EN_ERROR_MESSAGES.ERR_UNSAFE_TARGET_URL}`,
    );
    expect(formatBuilderCodeError(ERROR_CODE.ERR_HANDLE_REVOKED)).toBe(
      `${ERROR_CODE.ERR_HANDLE_REVOKED} — ${EN_ERROR_MESSAGES.ERR_HANDLE_REVOKED}`,
    );
    expect(formatBuilderCodeError('ERR_CUSTOM_CODE', 'Custom detail')).toBe(
      'ERR_CUSTOM_CODE — Custom detail',
    );
  });

  it('mapBuilderApiErrorToFields ánh xạ đúng trường handle/blocks/form kèm chuỗi chuẩn EN_ERROR_MESSAGES', () => {
    expect(mapBuilderApiErrorToFields(ERROR_CODE.ERR_HANDLE_REVOKED, 'raw')).toEqual({
      handle: `${ERROR_CODE.ERR_HANDLE_REVOKED} — ${EN_ERROR_MESSAGES.ERR_HANDLE_REVOKED}`,
    });
    expect(mapBuilderApiErrorToFields(ERROR_CODE.ERR_HANDLE_RESERVED_OR_TAKEN, 'raw')).toEqual({
      handle: `${ERROR_CODE.ERR_HANDLE_RESERVED_OR_TAKEN} — ${EN_ERROR_MESSAGES.ERR_HANDLE_RESERVED_OR_TAKEN}`,
    });
    const unsafeErr = `${ERROR_CODE.ERR_UNSAFE_TARGET_URL} — ${EN_ERROR_MESSAGES.ERR_UNSAFE_TARGET_URL}`;
    expect(mapBuilderApiErrorToFields(ERROR_CODE.ERR_UNSAFE_TARGET_URL, 'raw')).toEqual({
      blocks: unsafeErr,
      form: unsafeErr,
    });
    expect(mapBuilderApiErrorToFields(ERROR_CODE.ERR_STAGE_BLOCK_QUOTA_EXCEEDED, 'raw')).toEqual({
      blocks: `${ERROR_CODE.ERR_STAGE_BLOCK_QUOTA_EXCEEDED} — ${EN_ERROR_MESSAGES.ERR_STAGE_BLOCK_QUOTA_EXCEEDED}`,
    });
    expect(mapBuilderApiErrorToFields(ERROR_CODE.ERR_RESOURCE_SUSPENDED, 'raw')).toEqual({
      form: `${ERROR_CODE.ERR_RESOURCE_SUSPENDED} — ${EN_ERROR_MESSAGES.ERR_RESOURCE_SUSPENDED}`,
    });
    expect(mapBuilderApiErrorToFields('ERR_INTERNAL', 'Server down')).toEqual({
      form: `${ERROR_CODE.ERR_INTERNAL} — ${EN_ERROR_MESSAGES.ERR_INTERNAL}`,
    });
    expect(mapBuilderApiErrorToFields('ERR_UNKNOWN_XYZ', 'Custom fallback')).toEqual({
      form: 'ERR_UNKNOWN_XYZ — Custom fallback',
    });
  });
});
