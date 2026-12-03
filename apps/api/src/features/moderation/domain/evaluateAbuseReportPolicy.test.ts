import { ERROR_CODE } from '@vibestage/contracts';
import { describe, expect, it } from 'vitest';
import { AppError } from '@api/shared/errors/AppError.js';
import {
  ABUSE_REPORT_MAX_PER_MINUTE,
  computeAbuseRateWindowStartEpoch,
  computeAbuseReportSlaDeadline,
  normalizeAbuseReportDetails,
  resolveAbuseReportTransition,
} from './evaluateAbuseReportPolicy.js';

describe('evaluateAbuseReportPolicy (E5-S1-T2a, BR-046, BR-047)', () => {
  it('áp dụng ngưỡng rate-limit 3 lượt mỗi cửa sổ 60 giây và làm tròn windowStartEpoch đúng chuẩn', () => {
    expect(ABUSE_REPORT_MAX_PER_MINUTE).toBe(3);
    expect(computeAbuseRateWindowStartEpoch(1_764_500_039_999)).toBe(1_764_499_980);
    expect(computeAbuseRateWindowStartEpoch(1_764_500_040_000)).toBe(1_764_500_040);
  });

  it('chuẩn hóa details rỗng hoặc chỉ có khoảng trắng thành null và giữ nội dung đã trim', () => {
    expect(normalizeAbuseReportDetails(undefined)).toBeNull();
    expect(normalizeAbuseReportDetails('   ')).toBeNull();
    expect(normalizeAbuseReportDetails('  Phishing link in block 1  ')).toBe('Phishing link in block 1');
  });

  it('tính hạn xử lý SLA đúng 24 giờ từ thời điểm tạo báo cáo (BR-047)', () => {
    expect(computeAbuseReportSlaDeadline('2026-12-03T10:15:00.000Z')).toBe('2026-12-04T10:15:00.000Z');
  });

  it('cho phép chuyển trạng thái từ open sang actioned_suspended hoặc dismissed với audit action khớp', () => {
    expect(
      resolveAbuseReportTransition({
        currentStatus: 'open',
        decision: 'suspend',
        resolutionNote: '  Confirmed phishing redirect.  ',
      }),
    ).toEqual({
      nextStatus: 'actioned_suspended',
      auditAction: 'abuse_report_suspend',
      shouldSuspendTarget: true,
      normalizedNote: 'Confirmed phishing redirect.',
    });

    expect(
      resolveAbuseReportTransition({
        currentStatus: 'open',
        decision: 'dismiss',
        resolutionNote: 'False positive.',
      }),
    ).toEqual({
      nextStatus: 'dismissed',
      auditAction: 'abuse_report_dismiss',
      shouldSuspendTarget: false,
      normalizedNote: 'False positive.',
    });
  });

  it('chặn 400 ERR_BAD_REQUEST khi báo cáo đã được xử lý trước đó hoặc thiếu ghi chú xử lý', () => {
    for (const currentStatus of ['actioned_suspended', 'dismissed'] as const) {
      expect(() =>
        resolveAbuseReportTransition({
          currentStatus,
          decision: 'dismiss',
          resolutionNote: 'Duplicate resolve attempt',
        }),
      ).toThrowError(AppError);

      try {
        resolveAbuseReportTransition({
          currentStatus,
          decision: 'suspend',
          resolutionNote: 'Duplicate resolve attempt',
        });
      } catch (error: unknown) {
        expect((error as AppError).httpStatus).toBe(400);
        expect((error as AppError).code).toBe(ERROR_CODE.ERR_BAD_REQUEST);
      }
    }

    expect(() =>
      resolveAbuseReportTransition({
        currentStatus: 'open',
        decision: 'dismiss',
        resolutionNote: '   ',
      }),
    ).toThrowError(AppError);
  });
});
