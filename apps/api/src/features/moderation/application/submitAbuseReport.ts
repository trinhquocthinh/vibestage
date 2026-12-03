import { ERROR_CODE, type AbuseReportDto, type CreateAbuseReportBodyDto } from '@vibestage/contracts';
import { normalizeClientIp } from '@api/features/social-exports/domain/computeGuestQuotaKey.js';
import { AppError } from '@api/shared/errors/AppError.js';
import { hmacSha256Hex } from '@api/shared/utils/crypto/hmacSign.js';
import {
  ABUSE_REPORT_MAX_PER_MINUTE,
  computeAbuseRateWindowStartEpoch,
  normalizeAbuseReportDetails,
} from '../domain/evaluateAbuseReportPolicy.js';
import type { ModerationRepositoryPort } from './ports/moderationRepositoryPort.js';

interface SubmitAbuseReportInput {
  readonly cfConnectingIp: string | undefined;
  readonly environment: string;
  readonly quotaSecret: string;
  readonly body: CreateAbuseReportBodyDto;
}

interface SubmitAbuseReportDeps {
  readonly moderationRepository: ModerationRepositoryPort;
  readonly now?: () => Date;
  readonly generateReportId?: () => string;
}

// Use case tiếp nhận báo cáo vi phạm công khai: kiểm rate-limit trước, xác thực target published, băm HMAC IP (TC-036).
export async function submitAbuseReport(
  input: SubmitAbuseReportInput,
  deps: SubmitAbuseReportDeps,
): Promise<AbuseReportDto> {
  const now = deps.now ? deps.now() : new Date();
  const clientIp = normalizeClientIp(input.cfConnectingIp, input.environment);
  const windowStartEpoch = computeAbuseRateWindowStartEpoch(now.getTime());
  const bucketKey = await hmacSha256Hex(input.quotaSecret, `abuse-report:${clientIp}`);

  const allowed = await deps.moderationRepository.consumeAbuseRateLimit({
    bucketKey,
    windowStartEpoch,
    maxHitsPerWindow: ABUSE_REPORT_MAX_PER_MINUTE,
  });
  if (!allowed) {
    throw new AppError(ERROR_CODE.ERR_RATE_LIMITED, 429, 'Too many abuse reports. Please try again later.');
  }

  const target = await deps.moderationRepository.findPublishedTarget(
    input.body.targetType,
    input.body.targetId,
  );
  if (!target) {
    throw new AppError(ERROR_CODE.ERR_NOT_FOUND, 404, 'The reported resource was not found.');
  }

  const reporterFingerprintHash = await hmacSha256Hex(input.quotaSecret, `abuse-reporter:${clientIp}`);
  const reportId = deps.generateReportId
    ? deps.generateReportId()
    : `rep_${crypto.randomUUID().replace(/-/gu, '')}`;

  return deps.moderationRepository.createAbuseReport({
    id: reportId,
    targetType: target.targetType,
    targetId: target.targetId,
    reason: input.body.reason,
    details: normalizeAbuseReportDetails(input.body.details),
    reporterFingerprintHash,
    createdAt: now.toISOString(),
  });
}
