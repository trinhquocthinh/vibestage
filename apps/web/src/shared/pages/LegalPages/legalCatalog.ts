import { LEGAL_DMCA_DOC } from './legalDmcaDoc.js';
import { LEGAL_LICENSE_DOC } from './legalLicenseDoc.js';
import { LEGAL_PRIVACY_DOC } from './legalPrivacyDoc.js';
import { LEGAL_REFUND_DOC } from './legalRefundDoc.js';
import { LEGAL_TERMS_DOC } from './legalTermsDoc.js';
import type { LegalDocument } from './legalTypes.js';

export const LEGAL_DOCUMENTS: readonly LegalDocument[] = [
  LEGAL_TERMS_DOC,
  LEGAL_PRIVACY_DOC,
  LEGAL_LICENSE_DOC,
  LEGAL_DMCA_DOC,
  LEGAL_REFUND_DOC,
] as const;

export function findLegalDocument(slug: string | null): LegalDocument | null {
  if (!slug) return null;
  return LEGAL_DOCUMENTS.find((doc) => doc.slug === slug) ?? null;
}
