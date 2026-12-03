import type { LegalDocument } from './legalTypes.js';

export const LEGAL_REFUND_DOC: LegalDocument = {
  slug: 'refund',
  shortLabel: 'Refund & Grace',
  title: 'Billing, Refund & Grace Period Policy',
  summary:
    'MVP Beta is 100% free; planned v1.1 Pro ($9/mo) billing via Polar.sh MoR with 14-day refunds, 7-day grace period, and non-destructive downgrade.',
  ruleRefs: 'BR-055 · F-28',
  sourceMarkdown: 'legal/refund-and-grace-policy.md',
  sections: [
    {
      heading: '1. MVP Beta Free Status (Zero Charges Collected)',
      paragraphs: [
        'During MVP Beta, VibeStage is free to use and collects zero credit card details or recurring charges. Clicking "Upgrade to Pro — $9/mo" in /settings only registers early-access interest for v1.1 (F-28).',
      ],
    },
    {
      heading: '2. Planned Pro Plan & Polar.sh Merchant of Record (v1.1)',
      paragraphs: [
        'When paid Pro ($9/month) billing opens in v1.1, checkout, VAT/sales tax remittance, invoicing, and payment processing will be managed by Polar.sh acting as Merchant of Record (MoR). VibeStage never stores raw card numbers.',
      ],
    },
    {
      heading: '3. 14-Day Refund Window & 7-Day Grace Period',
      paragraphs: [
        'Once paid billing launches in v1.1, every new subscription is protected by clear consumer safeguards (BR-055):',
      ],
      bullets: [
        '14-day full refund window on initial Pro charges processed directly via Polar.sh.',
        '7-day grace period (subscription_past_due) on failed renewals so your StageProfile stays live while you update payment details.',
        'Non-destructive downgrade: blocks above the Free limit (3 blocks) transition to archived_by_downgrade rather than being permanently deleted.',
      ],
    },
  ],
};
