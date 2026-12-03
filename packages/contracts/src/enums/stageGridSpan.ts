import { z } from 'zod';

// Kích thước ô lưới Bento hợp lệ của mỗi StageBlock trên trang hồ sơ công khai (SPEC-007).
export const STAGE_GRID_SPAN = {
  ONE_BY_ONE: '1x1',
  TWO_BY_ONE: '2x1',
  TWO_BY_TWO: '2x2',
} as const;

export type StageGridSpan = (typeof STAGE_GRID_SPAN)[keyof typeof STAGE_GRID_SPAN];

export const StageGridSpanSchema = z.enum([
  STAGE_GRID_SPAN.ONE_BY_ONE,
  STAGE_GRID_SPAN.TWO_BY_ONE,
  STAGE_GRID_SPAN.TWO_BY_TWO,
]);
