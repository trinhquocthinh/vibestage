import { EN_MODERATION_MESSAGES, type InterfaceLocale } from '@vibestage/contracts/i18n';
import { createWebTranslator, formatWebError } from '@web/shared/i18n/webI18n.js';
import { MAX_ABUSE_DETAILS_LENGTH, validateReportDetails } from '../domain/moderationQueuePolicy.js';
import { ModerationApiError, type ModerationApiPort, type ModerationReason } from './ports/moderationPort.js';

export { MAX_ABUSE_DETAILS_LENGTH };

export type SubmitPublicAbuseOutcome =
  { readonly ok: true } | { readonly ok: false; readonly message: string };

// Use case gửi báo cáo vi phạm công khai từ ReportAbuseDialog trên S5 (SPEC-013, BR-046).
export async function submitPublicAbuseReport(
  input: {
    readonly targetHandle: string;
    readonly reason: ModerationReason;
    readonly details: string;
  },
  port: ModerationApiPort,
  locale: InterfaceLocale,
): Promise<SubmitPublicAbuseOutcome> {
  const t = createWebTranslator(EN_MODERATION_MESSAGES, locale);
  const validated = validateReportDetails(input.details);
  if (!validated.ok) {
    return { ok: false, message: t('submitErrorFallback') };
  }

  try {
    await port.submitReport({
      targetType: 'stage_profile',
      targetId: input.targetHandle,
      reason: input.reason,
      ...(validated.value !== undefined ? { details: validated.value } : {}),
    });
    return { ok: true };
  } catch (error: unknown) {
    const code = error instanceof ModerationApiError ? error.code : undefined;
    return { ok: false, message: formatWebError(code, t('submitErrorFallback'), locale) };
  }
}
