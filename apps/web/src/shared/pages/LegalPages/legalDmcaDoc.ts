import type { LegalDocument } from './legalTypes.js';

export const LEGAL_DMCA_DOC: LegalDocument = {
  slug: 'dmca',
  shortLabel: 'DMCA & Abuse',
  title: 'DMCA, Copyright & Abuse Takedown Policy',
  summary:
    'Always-visible Report controls, < 24h takedown SLA under Decree 147/2024, DMCA notice requirements, and counter-notices.',
  ruleRefs: 'BR-046 · BR-047 · BR-052',
  sourceMarkdown: 'legal/dmca-and-abuse.md',
  sections: [
    {
      heading: '1. Public Reporting & 24-Hour Takedown SLA',
      paragraphs: [
        'Every public StageProfile (/stages/:handle) includes an always-visible Report control so visitors can flag abusive, unlawful, or infringing content (BR-046).',
        'VibeStage reviews and acts upon valid abuse and statutory takedown reports within 24 hours, aligned with Vietnam Decree 147/2024/ND-CP and DMCA Safe Harbor practices (BR-047).',
      ],
    },
    {
      heading: '2. Submitting a DMCA Copyright Takedown Notice',
      paragraphs: ['Email vibestage-dmca@toniboy.io.vn with the following details:'],
      bullets: [
        'Identification of the copyrighted work claimed to be infringed.',
        'Exact VibeStage URL (/stages/:handle or scene URL) of the disputed material.',
        'Your full name, organization (if applicable), and direct contact email.',
        'A good-faith statement that the disputed use is unauthorized by the copyright owner or law.',
        'An accuracy confirmation and your electronic signature confirming authorization to act.',
      ],
    },
    {
      heading: '3. Counter-Notification & Repeat Infringers',
      paragraphs: [
        'Creators who believe material was removed by mistake may submit a counter-notice to vibestage-dmca@toniboy.io.vn identifying the URL and basis for restoration.',
        'Confirmed severe abuse, malware/phishing distribution, or repeated valid copyright strikes result in account suspension and OAuth identity blocking with an immutable audit log (BR-052).',
      ],
    },
  ],
};
