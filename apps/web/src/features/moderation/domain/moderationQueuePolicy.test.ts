import { describe, expect, it } from 'vitest';
import {
  evaluateSlaCountdown,
  formatSlaCountdownText,
  MAX_ABUSE_DETAILS_LENGTH,
  MAX_RESOLUTION_NOTE_LENGTH,
  validateReportDetails,
  validateResolutionNote,
} from './moderationQueuePolicy.js';

describe('moderationQueuePolicy (E5-S1-T2b, BR-046, BR-047)', () => {
  it('phân loại đúng 4 mức SLA (normal >= 12h, warning < 12h, urgent < 4h, overdue <= 0) và định dạng tabular-nums', () => {
    const baseMs = Date.parse('2026-12-03T10:00:00.000Z');

    const normal = evaluateSlaCountdown('2026-12-04T06:30:00.000Z', baseMs);
    expect(normal.urgency).toBe('normal');
    expect(formatSlaCountdownText(normal)).toBe('20h 30m');

    const warning = evaluateSlaCountdown('2026-12-03T18:15:00.000Z', baseMs);
    expect(warning.urgency).toBe('warning');
    expect(formatSlaCountdownText(warning)).toBe('08h 15m');

    const urgent = evaluateSlaCountdown('2026-12-03T12:05:00.000Z', baseMs);
    expect(urgent.urgency).toBe('urgent');
    expect(formatSlaCountdownText(urgent)).toBe('02h 05m');

    const overdue = evaluateSlaCountdown('2026-12-03T08:40:00.000Z', baseMs);
    expect(overdue.urgency).toBe('overdue');
    expect(formatSlaCountdownText(overdue)).toBe('01h 20m');
  });

  it('xử lý an toàn chuỗi thời gian không hợp lệ mà không sinh NaN', () => {
    const fallback = evaluateSlaCountdown('invalid-iso-date', Date.now());
    expect(fallback.urgency).toBe('normal');
    expect(formatSlaCountdownText(fallback)).toBe('00h 00m');
  });

  it('kiểm tra resolutionNote bắt buộc 1..500 ký tự sau trim', () => {
    expect(MAX_RESOLUTION_NOTE_LENGTH).toBe(500);
    expect(validateResolutionNote('   ')).toEqual({ ok: false, reason: 'empty' });
    expect(validateResolutionNote('a'.repeat(501))).toEqual({ ok: false, reason: 'too_long' });
    expect(validateResolutionNote('  Confirmed phishing redirect.  ')).toEqual({
      ok: true,
      value: 'Confirmed phishing redirect.',
    });
  });

  it('chuẩn hóa details tùy chọn tối đa 500 ký tự (rỗng -> undefined)', () => {
    expect(MAX_ABUSE_DETAILS_LENGTH).toBe(500);
    expect(validateReportDetails('   ')).toEqual({ ok: true, value: undefined });
    expect(validateReportDetails('  Suspicious checkout link  ')).toEqual({
      ok: true,
      value: 'Suspicious checkout link',
    });
    expect(validateReportDetails('x'.repeat(501))).toEqual({ ok: false, reason: 'too_long' });
  });
});
