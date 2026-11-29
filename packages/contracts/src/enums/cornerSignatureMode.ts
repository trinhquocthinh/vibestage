// Chế độ nhãn nhận diện góc CornerSignature theo BR-022 & BR-023 (cấm dùng TS enum).
export const CORNER_SIGNATURE_MODE = {
  PLATFORM_BADGE: 'platform_badge',
  CUSTOM_HANDLE: 'custom_handle',
  NONE: 'none',
} as const;

export type CornerSignatureMode = (typeof CORNER_SIGNATURE_MODE)[keyof typeof CORNER_SIGNATURE_MODE];
