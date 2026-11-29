// Các cấp tư cách thành viên hợp lệ của VibeStage (BR-011).

export const SUBSCRIPTION_PLAN = {
  GUEST: 'guest',
  FREE: 'free',
  PRO: 'pro',
} as const;

export type SubscriptionPlan = (typeof SUBSCRIPTION_PLAN)[keyof typeof SUBSCRIPTION_PLAN];
