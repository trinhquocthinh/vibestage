// Namespace i18n cho S1 Catalog, S2 Studio, S3 Social Export và S7 Auth/Onboarding (SPEC-016).
export const EN_STUDIO_MESSAGES = {
  catalogHeading: 'Interactive 3D Preset Gallery',
  catalogShowingCount: 'Showing {visible} of {total} presets',
  catalogFilterAll: 'All',
  catalogFilterFree: 'Free',
  catalogFilterPro: 'Pro',
  studioWebglLive: 'WEBGL LIVE',
  studioExportImage: 'Export Image',
  studioSaveAndPublish: 'Save & Publish Scene',
  studioSavingScene: 'Saving...',
  studioUnpublishScene: 'Unpublish to Draft',
  studioManageInBuilder: 'Manage in Stage Builder →',
  studioSceneTitleLabel: 'Scene Title',
  exportModalTitle: 'Export Social Asset',
  exportDownloadCta: 'Render & Download',
  authContinueGithub: 'Continue with GitHub',
  authContinueGoogle: 'Continue with Google',
  authConnecting: 'Connecting...',
  authAcceptTermsLabel: 'I accept the Terms of Service and Privacy Policy',
  authCompleteRegistration: 'Complete Sign Up',
} as const;

export type StudioMessageKey = keyof typeof EN_STUDIO_MESSAGES;
