type LegalDocumentSlug = 'terms' | 'privacy' | 'license' | 'dmca' | 'refund';

interface LegalSection {
  readonly heading: string;
  readonly paragraphs: readonly string[];
  readonly bullets?: readonly string[];
}

export interface LegalDocument {
  readonly slug: LegalDocumentSlug;
  readonly shortLabel: string;
  readonly title: string;
  readonly summary: string;
  readonly ruleRefs: string;
  readonly sourceMarkdown: string;
  readonly sections: readonly LegalSection[];
}

interface LegalContactEntry {
  readonly id: 'abuse' | 'dmca' | 'privacy';
  readonly label: string;
  readonly email: string;
  readonly purpose: string;
}

export const LEGAL_DRAFT_DATE = '2026-12-03';
export const LEGAL_LOCALE_NOTE = 'English (EN active) · Vietnamese (VI) edition scheduled for v1.1';
export const LEGAL_COUNSEL_NOTICE =
  'Draft for MVP Beta — must be reviewed by qualified legal and tax counsel before enabling paid Pro subscriptions in v1.1.';

export const LEGAL_CONTACTS: readonly LegalContactEntry[] = [
  {
    id: 'abuse',
    label: 'Abuse & Policy Violations',
    email: 'vibestage-abuse@toniboy.io.vn',
    purpose: 'Report harmful content, phishing, or Decree 147 takedowns (< 24h SLA).',
  },
  {
    id: 'dmca',
    label: 'DMCA & Licensing',
    email: 'vibestage-dmca@toniboy.io.vn',
    purpose: 'Submit copyright takedown notices, counter-notices, or export license inquiries.',
  },
  {
    id: 'privacy',
    label: 'Privacy & Account Data',
    email: 'vibestage-privacy@toniboy.io.vn',
    purpose: 'Personal data inquiries, Law 91/2025/QH15 / GDPR requests, and billing questions.',
  },
] as const;
