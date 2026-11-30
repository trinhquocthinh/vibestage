import { PRODUCT_EVENT_NAME } from '@vibestage/contracts';
import { describe, expect, it } from 'vitest';
import { AppError, ERROR_CODE } from '@api/shared/errors/AppError.js';
import { resolveDailyMeasurementId, sanitizeProductEventBatch } from './productEventCatalog.js';

const FIXED_NOW = new Date('2026-11-30T10:00:00.000Z');
const ALL_VALID_EVENTS = [
  PRODUCT_EVENT_NAME.PRESET_OPENED,
  PRODUCT_EVENT_NAME.PARAM_CHANGED_FIRST,
  PRODUCT_EVENT_NAME.SOCIAL_EXPORT_COMMITTED,
  PRODUCT_EVENT_NAME.SCENE_SAVED,
  PRODUCT_EVENT_NAME.SIGNUP_COMPLETED,
  PRODUCT_EVENT_NAME.STAGE_PUBLISHED,
  PRODUCT_EVENT_NAME.REMIX_CLICKED,
  PRODUCT_EVENT_NAME.REMIX_COMPLETED,
  PRODUCT_EVENT_NAME.PRO_INTENT_CLICKED,
  PRODUCT_EVENT_NAME.BADGE_CLICKED,
] as const;

describe('productEventCatalog & resolveDailyMeasurementId (SPEC-017, BR-050, TC-064)', () => {
  it('TC-064: từ chối toàn bộ lô bằng 422 ERR_UNKNOWN_EVENT khi chứa page_scroll_depth sau sự kiện hợp lệ', () => {
    let caught: unknown;
    try {
      sanitizeProductEventBatch({
        events: [
          { name: PRODUCT_EVENT_NAME.PRESET_OPENED, occurredAtMs: FIXED_NOW.getTime() },
          { name: 'page_scroll_depth', occurredAtMs: FIXED_NOW.getTime() + 1000 },
        ],
        measurementId: '2026-11-30_0123456789abcdef01234567',
        userId: null,
        now: FIXED_NOW,
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(AppError);
    expect((caught as AppError).httpStatus).toBe(422);
    expect((caught as AppError).code).toBe(ERROR_CODE.ERR_UNKNOWN_EVENT);
  });

  it('chấp nhận đủ 10 tên sự kiện hợp lệ trong danh mục cố định', () => {
    let counter = 0;
    const sanitized = sanitizeProductEventBatch({
      events: ALL_VALID_EVENTS.map((name, idx) => ({
        name,
        occurredAtMs: FIXED_NOW.getTime() - idx * 1000,
      })),
      measurementId: '2026-11-30_0123456789abcdef01234567',
      userId: null,
      now: FIXED_NOW,
      generateEventId: () => `evt_${++counter}`,
    });

    expect(sanitized).toHaveLength(10);
    expect(sanitized.map((item) => item.name)).toEqual([...ALL_VALID_EVENTS]);
    expect(sanitized.every((item) => item.utcDate === '2026-11-30')).toBe(true);
  });

  it('BR-050: chỉ giữ 3 trường presetId/ref/elapsedMs, loại ref dạng URL/email/IP và chặn rò rỉ PII', () => {
    const sanitized = sanitizeProductEventBatch({
      events: [
        {
          name: PRODUCT_EVENT_NAME.PRESET_OPENED,
          occurredAtMs: FIXED_NOW.getTime(),
          props: {
            presetId: 'preset_3d_tilt',
            ref: 'badge',
            elapsedMsSinceOpen: 42_000,
            email: 'leak@example.com',
            ip: '203.0.113.88',
            userAgent: 'Mozilla/5.0',
          },
        },
        {
          name: PRODUCT_EVENT_NAME.BADGE_CLICKED,
          occurredAtMs: FIXED_NOW.getTime(),
          props: { ref: 'https://evil.example/phish', elapsedMsSinceOpen: 86_400_001 },
        },
        {
          name: PRODUCT_EVENT_NAME.REMIX_CLICKED,
          occurredAtMs: FIXED_NOW.getTime(),
          props: { ref: 'leak@example.com', elapsedMsSinceOpen: -5 },
        },
        {
          name: PRODUCT_EVENT_NAME.SCENE_SAVED,
          occurredAtMs: FIXED_NOW.getTime(),
          props: { ref: '203.0.113.88', elapsedMsSinceOpen: 86_400_000 },
        },
        {
          name: PRODUCT_EVENT_NAME.PARAM_CHANGED_FIRST,
          occurredAtMs: FIXED_NOW.getTime(),
          props: { elapsedMsSinceOpen: 41_999.6 },
        },
      ],
      measurementId: '2026-11-30_0123456789abcdef01234567',
      userId: null,
      now: FIXED_NOW,
    });

    expect(sanitized[0]).toMatchObject({
      presetId: 'preset_3d_tilt',
      ref: 'badge',
      elapsedMs: 42_000,
    });
    expect(sanitized[1]).toMatchObject({ ref: null, elapsedMs: null });
    expect(sanitized[2]).toMatchObject({ ref: null, elapsedMs: null });
    expect(sanitized[3]).toMatchObject({ ref: null, elapsedMs: 86_400_000 });
    expect(sanitized[4]).toMatchObject({ elapsedMs: 42_000 });

    const serialized = JSON.stringify(sanitized);
    expect(serialized).not.toContain('leak@example.com');
    expect(serialized).not.toContain('203.0.113.88');
    expect(serialized).not.toContain('Mozilla/5.0');
  });

  it('clamp mốc thời gian lệch quá khứ/tương lai (2099) về [now - 24h, now + 5m] và khử trùng pro_intent_clicked theo userId', () => {
    const future2099 = Date.parse('2099-01-01T00:00:00.000Z');
    const ancient2000 = Date.parse('2000-01-01T00:00:00.000Z');

    const sanitized = sanitizeProductEventBatch({
      events: [
        { name: PRODUCT_EVENT_NAME.PRO_INTENT_CLICKED, occurredAtMs: future2099 },
        { name: PRODUCT_EVENT_NAME.PRO_INTENT_CLICKED, occurredAtMs: FIXED_NOW.getTime() },
        { name: PRODUCT_EVENT_NAME.PRESET_OPENED, occurredAtMs: ancient2000 },
      ],
      measurementId: '2026-11-30_0123456789abcdef01234567',
      userId: 'user_free_1',
      now: FIXED_NOW,
    });

    expect(sanitized).toHaveLength(2);
    expect(sanitized[0]?.name).toBe(PRODUCT_EVENT_NAME.PRO_INTENT_CLICKED);
    expect(sanitized[0]?.occurredAt).toBe('2026-11-30T10:05:00.000Z');
    expect(sanitized[0]?.userId).toBe('user_free_1');
    expect(sanitized[1]?.name).toBe(PRODUCT_EVENT_NAME.PRESET_OPENED);
    expect(sanitized[1]?.occurredAt).toBe('2026-11-29T10:00:00.000Z');
    expect(sanitized[1]?.utcDate).toBe('2026-11-29');
  });

  it('resolveDailyMeasurementId xoay mới mỗi ngày UTC, không đặt HttpOnly và tái sử dụng khi trùng utcDate', () => {
    const freshProd = resolveDailyMeasurementId({
      cookieHeader: 'vs_mid=2026-11-29_0123456789abcdef01234567',
      utcDate: '2026-11-30',
      environment: 'production',
      generateRandomSuffix: () => 'abcdef0123456789abcdef01',
    });

    expect(freshProd.measurementId).toBe('2026-11-30_abcdef0123456789abcdef01');
    expect(freshProd.setCookieHeader).toBe(
      'vs_mid=2026-11-30_abcdef0123456789abcdef01; Path=/; SameSite=Lax; Max-Age=86400; Secure',
    );
    expect(freshProd.setCookieHeader).not.toContain('HttpOnly');

    const freshLocal = resolveDailyMeasurementId({
      cookieHeader: undefined,
      utcDate: '2026-11-30',
      environment: 'local',
      generateRandomSuffix: () => '111111111111111111111111',
    });
    expect(freshLocal.setCookieHeader).toBe(
      'vs_mid=2026-11-30_111111111111111111111111; Path=/; SameSite=Lax; Max-Age=86400',
    );
    expect(freshLocal.setCookieHeader).not.toContain('Secure');

    const reused = resolveDailyMeasurementId({
      cookieHeader: 'theme=dark; vs_mid=2026-11-30_abcdef0123456789abcdef01',
      utcDate: '2026-11-30',
      environment: 'production',
      generateRandomSuffix: () => 'ffffffffffffffffffffffff',
    });
    expect(reused).toEqual({
      measurementId: '2026-11-30_abcdef0123456789abcdef01',
      setCookieHeader: null,
    });
  });
});
