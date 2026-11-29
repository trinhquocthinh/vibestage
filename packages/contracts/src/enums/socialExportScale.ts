// Hệ số độ phân giải kết xuất ấn phẩm SocialExport theo BR-022 & BR-023 (cấm dùng TS enum).
export const SOCIAL_EXPORT_SCALE = {
  ONE_X: '1x',
  TWO_X: '2x',
  FOUR_X: '4x',
} as const;

export type SocialExportScale = (typeof SOCIAL_EXPORT_SCALE)[keyof typeof SOCIAL_EXPORT_SCALE];
