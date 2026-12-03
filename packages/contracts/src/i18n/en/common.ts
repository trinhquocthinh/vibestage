// Namespace i18n dùng chung toàn ứng dụng (thương hiệu, điều hướng, nút hành động chung — SPEC-016).
export const EN_COMMON_MESSAGES = {
  brandName: 'VibeStage',
  brandMark: 'VS',
  primaryNavAriaLabel: 'Primary navigation',
  navPresets: 'Presets',
  navStudio: 'Studio',
  navStageBuilder: 'Stage Builder',
  navSettings: 'Settings',
  navSystemStatus: 'System Status',
  signIn: 'Sign in',
  signOut: 'Sign out',
  tryAgain: 'Try again',
  retry: 'Retry',
  close: 'Close',
  cancel: 'Cancel',
  copyLink: 'Copy Link',
  copied: 'Copied',
  madeWithVibeStage: 'Made with VibeStage',
  proBadge: 'PRO',
  statusPublished: 'PUBLISHED',
  statusDraft: 'DRAFT',
  statusArchived: 'ARCHIVED',
  statusSuspended: 'SUSPENDED',
} as const;

export type CommonMessageKey = keyof typeof EN_COMMON_MESSAGES;
