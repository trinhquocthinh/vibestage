import type { LegalDocument } from './legalTypes.js';

export const LEGAL_TERMS_DOC: LegalDocument = {
  slug: 'terms',
  shortLabel: 'Terms',
  title: 'Terms of Service',
  summary:
    'One-way 3D creation tool scope (Decree 147/2024), account consent, Remix ownership, moderation, and handle rules.',
  ruleRefs: 'BR-036 · BR-042 · BR-044 · BR-047 · BR-052 · BR-053',
  sourceMarkdown: 'legal/terms-of-service.md',
  sections: [
    {
      heading: '1. Nature of the Service (One-Way Creation Tool)',
      paragraphs: [
        'VibeStage is a one-way interactive 3D/WebGL creation and portfolio showcase tool. It is not a bidirectional social network and deliberately omits public feeds, comments, direct messaging, likes, followers, and algorithmic discovery streams (Vietnam Decree 147/2024/ND-CP & BR-036).',
      ],
    },
    {
      heading: '2. Accounts & Explicit Consent',
      paragraphs: [
        'Guests can customize presets and export Social Kit visuals without registering. Saving scenes or publishing a StageProfile requires passwordless OAuth 2.0 PKCE sign-in and explicit acceptance of these Terms and our Privacy Policy (BR-042).',
        'VibeStage collects zero government identification documents (no CCCD, CMND, passport, or SSN).',
      ],
    },
    {
      heading: '3. User Content, Remixes & Ownership',
      paragraphs: [
        'You keep ownership of your original scene configurations, copy, and uploaded media. Publishing a remixable scene permits other creators to build independent derivative Remix scenes.',
        'Deleting your account permanently removes your profile, scenes, and uploaded R2 assets within 60 seconds while preserving independent public Remix scenes created by other users (BR-044).',
      ],
    },
    {
      heading: '4. Acceptable Use, Moderation & Handle Reclamation',
      paragraphs: [
        'Unlawful, infringing, phishing, or abusive content is prohibited. Valid reports are reviewed and acted upon within 24 hours under Vietnam Decree 147/2024/ND-CP (BR-047).',
      ],
      bullets: [
        'Administrators may unpublish violating scenes, suspend accounts, or block abusive OAuth identities (BR-052).',
        'Reserved, trademark-infringing, or abusive handles may be reclaimed with an immutable audit trail (BR-053).',
        'During MVP Beta, the platform is provided "as is" and "as available" without uptime warranties.',
      ],
    },
  ],
};
