import { describe, expect, it } from 'vitest';
import {
  computeGuestQuotaKeyInput,
  formatSocialExportActorKey,
  formatUtcQuotaDate,
  normalizeClientIp,
} from './computeGuestQuotaKey.js';

describe('computeGuestQuotaKey (BR-026, TC-049)', () => {
  it('định dạng ngày hạn mức theo UTC và chuyển ngày đúng mốc 00:00 UTC (TC-049)', () => {
    const beforeMidnight = new Date('2026-11-29T23:59:50.000Z');
    const afterMidnight = new Date('2026-11-30T00:00:01.000Z');

    expect(formatUtcQuotaDate(beforeMidnight)).toBe('2026-11-29');
    expect(formatUtcQuotaDate(afterMidnight)).toBe('2026-11-30');
  });

  it('chuẩn hóa địa chỉ IP từ CF-Connecting-IP và áp dụng fallback an toàn theo môi trường', () => {
    expect(normalizeClientIp('  203.0.113.42  ', 'production')).toBe('203.0.113.42');
    expect(normalizeClientIp(undefined, 'local')).toBe('127.0.0.1');
    expect(normalizeClientIp('   ', 'local')).toBe('127.0.0.1');
    expect(normalizeClientIp(undefined, 'sit')).toBe('unknown-client');
    expect(normalizeClientIp('', 'production')).toBe('unknown-client');
  });

  it('ghép đầu vào băm guest theo ngày và tạo actorKey tách biệt member/guest không chứa IP thô', () => {
    expect(computeGuestQuotaKeyInput('203.0.113.42', '2026-11-30')).toBe('203.0.113.42:2026-11-30');
    expect(formatSocialExportActorKey({ kind: 'member', userId: 'usr_123' })).toBe('u:usr_123');
    expect(formatSocialExportActorKey({ kind: 'guest', guestHmacHex: 'deadbeef' })).toBe('g:deadbeef');
  });
});
