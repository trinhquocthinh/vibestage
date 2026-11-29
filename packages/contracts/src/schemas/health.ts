import { z } from 'zod';

// Lược đồ phản hồi sức khỏe hệ thống (/api/v1/health) và phong bì lỗi chuẩn (04-sdd.md §4.3).
export const HealthResponseSchema = z.object({
  ok: z.literal(true),
  dbLatencyMs: z.number().nonnegative(),
  environment: z.string().min(1),
});

export type HealthResponseDto = z.infer<typeof HealthResponseSchema>;

export const ErrorEnvelopeSchema = z.object({
  error: z.object({
    code: z.string().min(1),
    message: z.string().min(1),
  }),
});

export type ErrorEnvelopeDto = z.infer<typeof ErrorEnvelopeSchema>;
