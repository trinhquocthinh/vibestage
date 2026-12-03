import type { LegalDocument } from './legalTypes.js';

export const LEGAL_PRIVACY_DOC: LegalDocument = {
  slug: 'privacy',
  shortLabel: 'Privacy',
  title: 'Privacy Policy',
  summary:
    'Data minimization under Vietnam Law 91/2025/QH15 & GDPR: zero CCCD, zero external CDN tracking, salted IP hashes, JSON export, and 60s hard delete.',
  ruleRefs: 'BR-041 · BR-042 · BR-043 · BR-044 · BR-051',
  sourceMarkdown: 'legal/privacy-policy.md',
  sections: [
    {
      heading: '1. Regulatory Baseline & Minimal Data Collection',
      paragraphs: [
        'Aligned with Vietnam Personal Data Protection Law No. 91/2025/QH15 (effective January 1, 2026) and core GDPR data-minimization principles, VibeStage stores only your verified OAuth email, display name, preferred locale, saved scenes, and StageProfile assets you explicitly upload.',
        'VibeStage never requests or stores CCCD, CMND, passport numbers, or other government identity records (BR-042).',
      ],
    },
    {
      heading: '2. Zero Third-Party CDN & IP Protection',
      paragraphs: [
        'All web fonts and UI assets are self-hosted on Cloudflare edge infrastructure. Settings and public StageProfile pages load zero external font CDNs or third-party OAuth avatar URLs, eliminating third-party visitor IP leakage (BR-041).',
        'Raw IP addresses are never written to our database; rate-limiting relies on short-lived cryptographically salted SHA-256 hashes.',
      ],
    },
    {
      heading: '3. Essential Cookies & Waitlist Retention',
      paragraphs: ['VibeStage uses strictly operational cookies with zero cross-site advertising trackers:'],
      bullets: [
        'vs_session: HttpOnly, Secure, SameSite=Lax authenticated session token.',
        'vs_guest_q: Signed guest daily export quota token.',
        'vs_mid: Rotated daily anonymous measurement token for aggregate product health.',
        'Waitlist emails collected with explicit consent are automatically purged within 6 months after Beta concludes unless you opt into an active subscription (BR-051).',
      ],
    },
    {
      heading: '4. Your Rights: JSON Export & 60-Second Hard Delete',
      paragraphs: [
        'Download your complete personal archive (vibestage-account-export.json) anytime from /settings (BR-043).',
        'Permanently erase your account, D1 database rows, and uploaded R2 media assets within 60 seconds by confirming DELETE in /settings, while keeping independent public Remix scenes intact (BR-044).',
      ],
    },
  ],
};
