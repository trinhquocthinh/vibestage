import { describe, expect, it, vi } from 'vitest';
import { joinWaitlist } from '../src/application/joinWaitlist.ts';
import { recordEvents } from '../src/application/recordEvents.ts';
import { removeWaitlist } from '../src/application/removeWaitlist.ts';
import { DomainError } from '../src/domain/waitlistPolicy.ts';
import {
  signWaitlistRemovalToken,
  verifyWaitlistRemovalToken,
} from '../src/infrastructure/hmacToken.ts';

describe('SPEC-018 Waitlist — Kiểm thử đơn vị (TC-066 & biên)', () => {
  it('TC-066: từ chối đăng ký khi consent = false và không ghi DB', async () => {
    const insertIdempotent = vi.fn();
    const consumeHit = vi.fn().mockResolvedValue(true);

    await expect(
      joinWaitlist(
        { email: 'Dev@Example.com', consent: false, ref: 'x_post', rateLimitKey: 'rl_1' },
        {
          waitlistRepo: { insertIdempotent, deleteByEmail: vi.fn() },
          rateLimiter: { consumeHit },
        },
      ),
    ).rejects.toMatchObject({
      code: 'ERR_WAITLIST_CONSENT_REQUIRED',
      httpStatus: 422,
    } satisfies Partial<DomainError>);

    expect(insertIdempotent).not.toHaveBeenCalled();
  });

  it('chuẩn hóa email chữ thường và từ chối email sai định dạng', async () => {
    const insertIdempotent = vi.fn().mockResolvedValue(undefined);
    const consumeHit = vi.fn().mockResolvedValue(true);

    await joinWaitlist(
      { email: '  Minh.Designer@Studio.DEV ', consent: true, ref: 'threads', rateLimitKey: 'rl_1' },
      {
        waitlistRepo: { insertIdempotent, deleteByEmail: vi.fn() },
        rateLimiter: { consumeHit },
      },
    );

    expect(insertIdempotent).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'minh.designer@studio.dev',
        ref: 'threads',
      }),
    );

    await expect(
      joinWaitlist(
        { email: 'invalid-email', consent: true, rateLimitKey: 'rl_1' },
        {
          waitlistRepo: { insertIdempotent, deleteByEmail: vi.fn() },
          rateLimiter: { consumeHit },
        },
      ),
    ).rejects.toMatchObject({ code: 'ERR_BAD_REQUEST', httpStatus: 400 });
  });

  it('ký và xác minh token hủy đăng ký waitlist bằng HMAC-SHA256', async () => {
    const secret = 'test-secret-0123456789abcdef';
    const token = await signWaitlistRemovalToken(secret, 'user@vibestage.dev');

    expect(await verifyWaitlistRemovalToken(secret, 'user@vibestage.dev', token)).toBe(true);
    expect(await verifyWaitlistRemovalToken(secret, 'other@vibestage.dev', token)).toBe(false);
    expect(await verifyWaitlistRemovalToken(secret, 'user@vibestage.dev', 'deadbeef')).toBe(false);

    const deleteByEmail = vi.fn().mockResolvedValue(true);
    const removed = await removeWaitlist(
      { email: 'user@vibestage.dev', token },
      {
        waitlistRepo: { insertIdempotent: vi.fn(), deleteByEmail },
        verifyToken: (email, t) => verifyWaitlistRemovalToken(secret, email, t),
      },
    );
    expect(removed).toEqual({ removed: true });
    expect(deleteByEmail).toHaveBeenCalledWith('user@vibestage.dev');
  });
});

describe('SPEC-017 ProductEvent — Kiểm thử đơn vị danh mục sự kiện', () => {
  it('từ chối sự kiện ngoài danh mục với ERR_UNKNOWN_EVENT', async () => {
    const insertBatch = vi.fn();
    await expect(
      recordEvents(
        { events: [{ name: 'page_scroll_depth', occurredAtMs: Date.now() }] },
        'rl_ev_1',
        {
          eventRepo: { insertBatch },
          rateLimiter: { consumeHit: vi.fn().mockResolvedValue(true) },
        },
      ),
    ).rejects.toMatchObject({ code: 'ERR_UNKNOWN_EVENT', httpStatus: 422 });
    expect(insertBatch).not.toHaveBeenCalled();
  });
});
