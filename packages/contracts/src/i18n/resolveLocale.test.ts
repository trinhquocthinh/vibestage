import { describe, expect, it } from 'vitest';
import {
  DEFAULT_INTERFACE_LOCALE,
  normalizeLocaleTag,
  parseAcceptLanguage,
  resolveInterfaceLocale,
  SUPPORTED_LOCALES,
} from './resolveLocale.js';

describe('resolveLocale (SPEC-016, BR-048, TC-043)', () => {
  it('xuất đúng bảng ngôn ngữ hỗ trợ và ngôn ngữ mặc định là en', () => {
    expect(SUPPORTED_LOCALES).toEqual({ EN: 'en', VI: 'vi' });
    expect(DEFAULT_INTERFACE_LOCALE).toBe('en');
  });

  it('normalizeLocaleTag chuẩn hóa đúng mã có subtag và từ chối mã ngoài danh sách hỗ trợ', () => {
    expect(normalizeLocaleTag('en')).toBe('en');
    expect(normalizeLocaleTag('en-US')).toBe('en');
    expect(normalizeLocaleTag(' EN_gb ')).toBe('en');
    expect(normalizeLocaleTag('vi')).toBe('vi');
    expect(normalizeLocaleTag('vi-VN')).toBe('vi');
    expect(normalizeLocaleTag('VI_vn')).toBe('vi');

    for (const unsupported of [
      null,
      undefined,
      '',
      '   ',
      'fr',
      'fr-FR',
      'ja-JP',
      'zh-CN',
      'en-<script>',
      'vi_$$$',
      `en-${'a'.repeat(40)}`,
    ]) {
      expect(normalizeLocaleTag(unsupported)).toBeNull();
    }
  });

  it('parseAcceptLanguage tôn trọng trọng số q theo RFC 9110, bỏ qua q=0/q=0x1 và giới hạn chuỗi cực dài', () => {
    expect(parseAcceptLanguage('fr-FR, fr;q=0.9, vi-VN;q=0.8, en-US;q=0.7')).toBe('vi');
    expect(parseAcceptLanguage('en-US;q=0.6, vi;q=0.9')).toBe('vi');
    expect(parseAcceptLanguage('vi;q=0, en-GB;q=0.5')).toBe('en');
    expect(parseAcceptLanguage('vi;q=0x1, en;q=0.5')).toBe('en');
    expect(parseAcceptLanguage('vi;q=, en;q=0.5')).toBe('en');
    expect(parseAcceptLanguage('vi;q=0, fr;q=0.9')).toBeNull();
    expect(parseAcceptLanguage('ja, ko;q=0.8')).toBeNull();
    expect(parseAcceptLanguage('')).toBeNull();
    expect(parseAcceptLanguage(undefined)).toBeNull();
    expect(parseAcceptLanguage('en-US, vi;q=1.5, fr;q=abc')).toBe('en');
    // Chặn đầu vào độc hại dài > 512 ký tự / > 16 phần tử: mục ở cuối vượt trần bị bỏ qua an toàn.
    expect(parseAcceptLanguage(`${'fr;q=0.5,'.repeat(30)}vi;q=0.9`)).toBeNull();
  });

  it('TC-043: resolveInterfaceLocale luôn mặc định en khi rỗng/không hỗ trợ và tuân thứ tự ưu tiên query > preferred > acceptLanguage > en', () => {
    expect(resolveInterfaceLocale()).toEqual({ activeLocale: 'en', fallbackLocale: 'en' });
    expect(
      resolveInterfaceLocale({ queryLocale: 'fr', preferredLocale: null, acceptLanguage: 'de-DE' }),
    ).toEqual({
      activeLocale: 'en',
      fallbackLocale: 'en',
    });
    expect(
      resolveInterfaceLocale({
        queryLocale: 'vi-VN',
        preferredLocale: 'en',
        acceptLanguage: 'en-US',
      }),
    ).toEqual({ activeLocale: 'vi', fallbackLocale: 'en' });
    expect(
      resolveInterfaceLocale({
        queryLocale: 'fr',
        preferredLocale: 'vi',
        acceptLanguage: 'en-US',
      }),
    ).toEqual({ activeLocale: 'vi', fallbackLocale: 'en' });
    expect(
      resolveInterfaceLocale({
        queryLocale: null,
        preferredLocale: null,
        acceptLanguage: 'fr;q=0.9, vi-VN;q=0.8',
      }),
    ).toEqual({ activeLocale: 'vi', fallbackLocale: 'en' });
  });
});
