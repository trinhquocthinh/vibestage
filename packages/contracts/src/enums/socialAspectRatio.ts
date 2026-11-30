// Tỷ lệ khung hình chuẩn của ấn phẩm SocialExport theo BR-020 (cấm dùng TS enum).
export const SOCIAL_ASPECT_RATIO = {
  SQUARE: '1:1',
  PORTRAIT: '4:5',
  LANDSCAPE: '16:9',
} as const;

export type SocialAspectRatio = (typeof SOCIAL_ASPECT_RATIO)[keyof typeof SOCIAL_ASPECT_RATIO];
