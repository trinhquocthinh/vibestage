import { z } from 'zod';

// Các loại tài nguyên công khai có thể bị báo cáo vi phạm (04-sdd.md SPEC-013, BR-046).
export const ABUSE_REPORT_TARGET_TYPE = {
  STAGE_PROFILE: 'stage_profile',
  SCENE: 'scene',
} as const;

export type AbuseReportTargetType = (typeof ABUSE_REPORT_TARGET_TYPE)[keyof typeof ABUSE_REPORT_TARGET_TYPE];

export const AbuseReportTargetTypeSchema = z.enum([
  ABUSE_REPORT_TARGET_TYPE.STAGE_PROFILE,
  ABUSE_REPORT_TARGET_TYPE.SCENE,
]);
