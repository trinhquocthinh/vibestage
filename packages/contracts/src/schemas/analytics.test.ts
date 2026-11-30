import { describe, expect, it } from 'vitest';
import {
  MAX_PRODUCT_EVENT_BATCH_SIZE,
  PRODUCT_EVENT_NAME,
  TrackProductEventsBodySchema,
  TrackProductEventsResponseSchema,
} from '../index.js';

describe('Lược đồ sự kiện phễu ẩn danh TrackProductEvents (SPEC-017, BR-050)', () => {
  it('tước bỏ trường lạ (email, ip, userAgent) trong props và giữ nguyên 3 trường hợp lệ', () => {
    const parsed = TrackProductEventsBodySchema.parse({
      events: [
        {
          name: PRODUCT_EVENT_NAME.PRESET_OPENED,
          occurredAtMs: 1_764_500_000_000,
          props: {
            presetId: 'preset_3d_tilt',
            ref: 'badge',
            elapsedMsSinceOpen: 42_000,
            email: 'leak@example.com',
            ip: '203.0.113.88',
            userAgent: 'Mozilla/5.0 SecretBrowser',
          },
        },
      ],
    });

    const firstProps = parsed.events[0]?.props as Record<string, unknown>;
    expect(firstProps).toEqual({
      presetId: 'preset_3d_tilt',
      ref: 'badge',
      elapsedMsSinceOpen: 42_000,
    });
    expect(firstProps).not.toHaveProperty('email');
    expect(firstProps).not.toHaveProperty('ip');
    expect(firstProps).not.toHaveProperty('userAgent');
  });

  it('chặn lô rỗng (0 sự kiện) và lô vượt quá 20 sự kiện (21 sự kiện)', () => {
    expect(TrackProductEventsBodySchema.safeParse({ events: [] }).success).toBe(false);

    const twentyValid = Array.from({ length: MAX_PRODUCT_EVENT_BATCH_SIZE }, (_, idx) => ({
      name: PRODUCT_EVENT_NAME.PRESET_OPENED,
      occurredAtMs: 1_764_500_000_000 + idx,
    }));
    expect(TrackProductEventsBodySchema.safeParse({ events: twentyValid }).success).toBe(true);

    const twentyOne = [
      ...twentyValid,
      { name: PRODUCT_EVENT_NAME.BADGE_CLICKED, occurredAtMs: 1_764_500_000_099 },
    ];
    expect(TrackProductEventsBodySchema.safeParse({ events: twentyOne }).success).toBe(false);
  });

  it('cho phép tên sự kiện lạ, số thực performance.now và chuỗi ref URL dài đi qua Zod để domain chuẩn hóa êm', () => {
    const parsed = TrackProductEventsBodySchema.safeParse({
      events: [
        {
          name: 'page_scroll_depth',
          occurredAtMs: 1_764_500_000_000.25,
          props: {
            ref: 'https://evil.example/some/very/long/path',
            elapsedMsSinceOpen: 41_982.4,
          },
        },
        {
          name: PRODUCT_EVENT_NAME.PRESET_OPENED,
          occurredAtMs: 1_764_500_000_000,
          props: { elapsedMsSinceOpen: -5 },
        },
      ],
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.events[0]?.name).toBe('page_scroll_depth');
      expect(parsed.data.events[0]?.props?.elapsedMsSinceOpen).toBe(41_982.4);
    }
  });

  it('xác thực đủ 10 tên sự kiện chuẩn và phản hồi accepted không âm', () => {
    expect(Object.values(PRODUCT_EVENT_NAME)).toHaveLength(10);
    expect(TrackProductEventsResponseSchema.parse({ accepted: 2 })).toEqual({ accepted: 2 });
    expect(TrackProductEventsResponseSchema.safeParse({ accepted: -1 }).success).toBe(false);
    expect(TrackProductEventsResponseSchema.safeParse({ accepted: 1.5 }).success).toBe(false);
  });
});
