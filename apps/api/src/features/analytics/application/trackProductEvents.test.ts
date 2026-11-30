import { PRODUCT_EVENT_NAME } from '@vibestage/contracts';
import { describe, expect, it, vi } from 'vitest';
import { ERROR_CODE } from '@api/shared/errors/AppError.js';
import { hmacSha256Hex } from '@api/shared/utils/crypto/hmacSign.js';
import type { ProductEventRepositoryPort } from './ports/productEventRepositoryPort.js';
import { trackProductEvents } from './trackProductEvents.js';

const SECRET = 'unit-test-analytics-secret-key-at-least-32-chars';
const FIXED_NOW = new Date('2026-11-30T10:00:45.000Z');
const EXPECTED_WINDOW_EPOCH = Math.floor(FIXED_NOW.getTime() / 60_000) * 60;
const GUEST = { kind: 'guest', plan: 'guest', userId: null } as const;

function createRepoMock(overrides?: Partial<ProductEventRepositoryPort>) {
  const consumeEventRateLimit = vi.fn<ProductEventRepositoryPort['consumeEventRateLimit']>(
    overrides?.consumeEventRateLimit ?? (async () => true),
  );
  const insertProductEventBatch = vi.fn<ProductEventRepositoryPort['insertProductEventBatch']>(
    overrides?.insertProductEventBatch ?? (async (events) => events.length),
  );
  const eventRepository: ProductEventRepositoryPort = {
    consumeEventRateLimit,
    insertProductEventBatch,
  };
  return { eventRepository, consumeEventRateLimit, insertProductEventBatch };
}

describe('trackProductEvents use case (SPEC-017, BR-050)', () => {
  it('kiểm tra rate limit trước khi ghi và ném 429 ERR_RATE_LIMITED khi vượt ngưỡng', async () => {
    const repo = createRepoMock({ consumeEventRateLimit: async () => false });
    const onSetMeasurementCookie = vi.fn();

    await expect(
      trackProductEvents(
        {
          actor: GUEST,
          cfConnectingIp: '203.0.113.88',
          environment: 'production',
          quotaSecret: SECRET,
          body: {
            events: [{ name: PRODUCT_EVENT_NAME.PRESET_OPENED, occurredAtMs: FIXED_NOW.getTime() }],
          },
          onSetMeasurementCookie,
        },
        { eventRepository: repo.eventRepository, now: () => FIXED_NOW },
      ),
    ).rejects.toMatchObject({ httpStatus: 429, code: ERROR_CODE.ERR_RATE_LIMITED });

    expect(repo.insertProductEventBatch).not.toHaveBeenCalled();
    expect(onSetMeasurementCookie).not.toHaveBeenCalled();
  });

  it('tính bucketKey bằng HMAC xoay theo windowStartEpoch không lộ IP thô, cấp Set-Cookie vs_mid mới cho guest và trả { accepted }', async () => {
    const repo = createRepoMock();
    const onSetMeasurementCookie = vi.fn();
    const expectedMac = await hmacSha256Hex(SECRET, `events:203.0.113.88:${EXPECTED_WINDOW_EPOCH}`);

    const result = await trackProductEvents(
      {
        actor: GUEST,
        cookieHeader: undefined,
        cfConnectingIp: '203.0.113.88',
        environment: 'production',
        quotaSecret: SECRET,
        body: {
          events: [
            {
              name: PRODUCT_EVENT_NAME.PRESET_OPENED,
              occurredAtMs: FIXED_NOW.getTime(),
              props: { presetId: 'preset_3d_tilt', ref: 'badge' },
            },
          ],
        },
        onSetMeasurementCookie,
      },
      {
        eventRepository: repo.eventRepository,
        now: () => FIXED_NOW,
        generateMeasurementSuffix: () => '0123456789abcdef01234567',
        generateEventId: () => 'evt_fixed_1',
      },
    );

    expect(result).toEqual({ accepted: 1 });
    expect(repo.consumeEventRateLimit).toHaveBeenCalledWith({
      bucketKey: `events:${expectedMac}`,
      windowStartEpoch: EXPECTED_WINDOW_EPOCH,
      maxHitsPerWindow: 60,
    });
    expect(repo.consumeEventRateLimit.mock.calls[0]?.[0]?.bucketKey).not.toContain('203.0.113.88');
    expect(onSetMeasurementCookie).toHaveBeenCalledWith(
      'vs_mid=2026-11-30_0123456789abcdef01234567; Path=/; SameSite=Lax; Max-Age=86400; Secure',
    );
    expect(repo.insertProductEventBatch).toHaveBeenCalledWith([
      expect.objectContaining({
        id: 'evt_fixed_1',
        name: PRODUCT_EVENT_NAME.PRESET_OPENED,
        measurementId: '2026-11-30_0123456789abcdef01234567',
        userId: null,
        presetId: 'preset_3d_tilt',
        ref: 'badge',
      }),
    ]);
  });

  it('truyền userId từ phiên thành viên, tái sử dụng vs_mid trong ngày và trả đúng số accepted thực ghi', async () => {
    const repo = createRepoMock({ insertProductEventBatch: async () => 0 });
    const onSetMeasurementCookie = vi.fn();

    const result = await trackProductEvents(
      {
        actor: { kind: 'member', plan: 'free', userId: 'usr_member_42' },
        cookieHeader: 'vs_mid=2026-11-30_abcdef0123456789abcdef01',
        cfConnectingIp: undefined,
        environment: 'local',
        quotaSecret: SECRET,
        body: {
          events: [{ name: PRODUCT_EVENT_NAME.PRO_INTENT_CLICKED, occurredAtMs: FIXED_NOW.getTime() }],
        },
        onSetMeasurementCookie,
      },
      { eventRepository: repo.eventRepository, now: () => FIXED_NOW },
    );

    expect(result).toEqual({ accepted: 0 });
    expect(onSetMeasurementCookie).not.toHaveBeenCalled();
    expect(repo.insertProductEventBatch).toHaveBeenCalledWith([
      expect.objectContaining({
        name: PRODUCT_EVENT_NAME.PRO_INTENT_CLICKED,
        measurementId: '2026-11-30_abcdef0123456789abcdef01',
        userId: 'usr_member_42',
      }),
    ]);
  });

  it('ném 422 ERR_UNKNOWN_EVENT và không gọi insertProductEventBatch hay cấp cookie khi lô có sự kiện lạ', async () => {
    const repo = createRepoMock();
    const onSetMeasurementCookie = vi.fn();

    await expect(
      trackProductEvents(
        {
          actor: GUEST,
          cfConnectingIp: '203.0.113.88',
          environment: 'production',
          quotaSecret: SECRET,
          body: {
            events: [
              { name: PRODUCT_EVENT_NAME.PRESET_OPENED, occurredAtMs: FIXED_NOW.getTime() },
              { name: 'page_scroll_depth', occurredAtMs: FIXED_NOW.getTime() },
            ],
          },
          onSetMeasurementCookie,
        },
        { eventRepository: repo.eventRepository, now: () => FIXED_NOW },
      ),
    ).rejects.toMatchObject({ httpStatus: 422, code: ERROR_CODE.ERR_UNKNOWN_EVENT });

    expect(repo.insertProductEventBatch).not.toHaveBeenCalled();
    expect(onSetMeasurementCookie).not.toHaveBeenCalled();
  });
});
