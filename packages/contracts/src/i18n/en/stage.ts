// Namespace i18n gọn nhẹ riêng cho màn S5 Hồ sơ Công khai (/stages/:handle) — bảo toàn ngân sách < 90 KB gzip (NFR-1, SPEC-016).
export const EN_STAGE_MESSAGES = {
  creatorProfileAriaLabel: 'Creator profile',
  showcaseAriaLabel: 'Interactive 3D showcase',
  loadingBlocksAriaLabel: 'Loading stage blocks',
  appearanceAriaLabel: 'Stage appearance',
  appearanceLabel: 'Appearance',
  themeLight: 'Light',
  themeDark: 'Dark',
  live3dBadge: 'LIVE 3D',
  remixButton: 'Remix',
  remixingButton: 'Remixing...',
  remixAriaLabel: 'Remix {title}',
  remixSignInAgain: 'Please sign in again to remix this scene.',
  remixGenericError: 'Unable to remix this scene right now. Please try again.',
  stageUnavailableCode: '404 · {code}',
  stageUnavailableTitle: 'This stage is unavailable',
  stageUnavailableDescription: 'This profile does not exist or has been temporarily paused.',
  exploreVibeStageCta: 'Explore VibeStage →',
  connectionErrorBadge: 'CONNECTION ERROR',
  loadErrorTitle: 'Unable to load this stage',
  loadErrorFallback: 'Unable to load this stage right now. Please try again.',
  reportButton: 'Report',
  reportAriaLabel: 'Report @{handle}',
} as const;

export type StageMessageKey = keyof typeof EN_STAGE_MESSAGES;
