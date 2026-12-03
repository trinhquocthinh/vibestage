import { EN_ERROR_MESSAGES, EN_STAGE_MESSAGES } from '@vibestage/contracts/i18n';
import { ERROR_CODE } from '@vibestage/contracts/public';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWebTranslator, formatWebError, resolveActiveWebLocale } from './webI18n.js';

describe('webI18n (SPEC-016, BR-048, TC-043, TC-044)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('TC-043: resolveActiveWebLocale ưu tiên ?lang=, lùi sang navigator.languages rồi mặc định en an toàn kể cả khi thiếu window/navigator', () => {
    expect(resolveActiveWebLocale('?lang=vi-VN', ['en-US'])).toBe('vi');
    expect(resolveActiveWebLocale('?lang=fr', ['fr-FR', 'vi-VN', 'en-US'])).toBe('vi');
    expect(resolveActiveWebLocale('?lang=de', ['ja-JP'])).toBe('en');
    expect(resolveActiveWebLocale('', [])).toBe('en');

    vi.stubGlobal('window', { location: { search: '?lang=vi' } });
    vi.stubGlobal('navigator', { languages: ['en-US'], language: 'en-US' });
    expect(resolveActiveWebLocale()).toBe('vi');

    vi.stubGlobal('window', undefined);
    vi.stubGlobal('navigator', undefined);
    expect(resolveActiveWebLocale()).toBe('en');

    vi.stubGlobal('window', {
      get location() {
        throw new DOMException('Blocked', 'SecurityError');
      },
    });
    vi.stubGlobal('navigator', {
      get languages() {
        throw new DOMException('Blocked', 'SecurityError');
      },
    });
    expect(resolveActiveWebLocale()).toBe('en');
  });

  it('TC-044: createWebTranslator dịch chuỗi theo namespace kèm nội suy biến và tự lùi về en', () => {
    const tEn = createWebTranslator(EN_STAGE_MESSAGES, 'en');
    expect(tEn('remixButton')).toBe('Remix');
    expect(tEn('remixAriaLabel', { title: '3D Glass Tilt Card' })).toBe('Remix 3D Glass Tilt Card');

    const tVi = createWebTranslator(EN_STAGE_MESSAGES, 'vi');
    expect(tVi('stageUnavailableTitle')).toBe(EN_STAGE_MESSAGES.stageUnavailableTitle);
  });

  it('formatWebError ánh xạ đúng mã ERR_* chuẩn, dùng fallback cho mã lạ và mặc định an toàn khi rỗng', () => {
    expect(formatWebError(ERROR_CODE.ERR_DAILY_QUOTA_EXCEEDED)).toBe(
      EN_ERROR_MESSAGES.ERR_DAILY_QUOTA_EXCEEDED,
    );
    expect(formatWebError(ERROR_CODE.ERR_REMIX_DISABLED)).toBe(EN_ERROR_MESSAGES.ERR_REMIX_DISABLED);
    expect(formatWebError('ERR_CUSTOM_UNKNOWN', 'Custom fallback message')).toBe('Custom fallback message');
    expect(formatWebError(null, 'Offline fallback')).toBe('Offline fallback');
    expect(formatWebError(undefined)).toBe('Something went wrong.');
    expect(formatWebError('')).toBe('Something went wrong.');
  });
});
