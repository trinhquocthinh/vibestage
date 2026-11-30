import { z } from 'zod';

// Giới hạn tối đa 20 sự kiện cho mỗi lô gửi tới POST /api/v1/events (SPEC-017).
export const MAX_PRODUCT_EVENT_BATCH_SIZE = 20;

// Chỉ cho phép đúng 3 thuộc tính an toàn theo BR-050; Zod tự tước bỏ các trường lạ (email, ip, userAgent...).
export const ProductEventPropsInputSchema = z.object({
  presetId: z.string().max(512).optional(),
  ref: z.string().max(512).optional(),
  elapsedMsSinceOpen: z.number().optional(),
});

export type ProductEventPropsInputDto = z.infer<typeof ProductEventPropsInputSchema>;

// Giữ name là chuỗi tổng quát ở tầng Zod để use case/domain trả đúng 422 ERR_UNKNOWN_EVENT (TC-064).
export const TrackProductEventItemInputSchema = z.object({
  name: z.string().min(1).max(128),
  occurredAtMs: z.number(),
  props: ProductEventPropsInputSchema.optional(),
});

export type TrackProductEventItemInputDto = z.infer<typeof TrackProductEventItemInputSchema>;

export const TrackProductEventsBodySchema = z.object({
  events: z.array(TrackProductEventItemInputSchema).min(1).max(MAX_PRODUCT_EVENT_BATCH_SIZE),
});

export type TrackProductEventsBodyDto = z.infer<typeof TrackProductEventsBodySchema>;

export const TrackProductEventsResponseSchema = z.object({
  accepted: z.number().int().nonnegative(),
});

export type TrackProductEventsResponseDto = z.infer<typeof TrackProductEventsResponseSchema>;
