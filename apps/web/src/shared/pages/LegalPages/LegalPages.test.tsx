import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LegalPages } from './LegalPages.js';

const EXPECTED_EMAILS = [
  'vibestage-abuse@toniboy.io.vn',
  'vibestage-dmca@toniboy.io.vn',
  'vibestage-privacy@toniboy.io.vn',
] as const;

const LEGAL_MARKDOWN_SPECS = [
  { file: 'terms-of-service.md', mustContain: ['Decree 147/2024', 'one-way', 'Remix'] },
  { file: 'privacy-policy.md', mustContain: ['91/2025/QH15', 'vs_session', '6 months', '60 seconds'] },
  { file: 'code-export-license.md', mustContain: ['clean_bundle', 'LICENSE.md', 'MIT'] },
  { file: 'dmca-and-abuse.md', mustContain: ['24 hours', 'Decree 147/2024', 'DMCA'] },
  { file: 'refund-and-grace-policy.md', mustContain: ['Polar.sh', '14', '7', 'archived_by_downgrade'] },
] as const;

describe('LegalPages & legal/*.md (E5-S2-T3, BR-042, BR-054, BR-055)', () => {
  it('hiển thị trang tổng hợp /legal đủ 5 tài liệu, 3 email liên hệ, cảnh báo rà soát luật sư & 0 ảnh ngoài', () => {
    const html = renderToStaticMarkup(<LegalPages slug={null} />);
    expect(html).toContain('Legal &amp; Trust Center');
    expect(html).toContain('Terms of Service');
    expect(html).toContain('Privacy Policy');
    expect(html).toContain('Code Export');
    expect(html).toContain('DMCA');
    expect(html).toContain('Refund');
    expect(html).toContain('legal and tax counsel');
    expect(html).toContain('v1.1');
    for (const email of EXPECTED_EMAILS) {
      expect(html).toContain(email);
    }
    expect(html).not.toContain('<img');
  });

  it('hiển thị chi tiết từng văn bản trong 5 slug hợp lệ (terms, privacy, license, dmca, refund)', () => {
    for (const [slug, marker] of [
      ['terms', 'Decree 147/2024'],
      ['privacy', '91/2025/QH15'],
      ['license', 'clean_bundle'],
      ['dmca', '24 hours'],
      ['refund', 'Polar.sh'],
    ] as const) {
      const html = renderToStaticMarkup(<LegalPages slug={slug} />);
      expect(html, `Slug ${slug} phải chứa nội dung "${marker}"`).toContain(marker);
      expect(html).toContain('legal and tax counsel');
      for (const email of EXPECTED_EMAILS) {
        expect(html).toContain(email);
      }
    }
  });

  it('hiển thị màn hình Legal Not Found tối giản có liên kết về /legal và / khi slug không tồn tại', () => {
    const html = renderToStaticMarkup(<LegalPages slug="unknown-doc" />);
    expect(html).toContain('data-testid="legal-not-found"');
    expect(html).toContain('href="/legal"');
    expect(html).toContain('href="/"');
  });

  it('xác nhận 5 tệp văn bản pháp lý legal/*.md tồn tại trên đĩa kèm đủ 3 email, ngày hiệu lực & ghi chú luật sư', () => {
    const legalDir = resolve(import.meta.dirname, '../../../../../../legal');
    for (const spec of LEGAL_MARKDOWN_SPECS) {
      const filePath = resolve(legalDir, spec.file);
      expect(existsSync(filePath), `Thiếu tệp ${spec.file}`).toBe(true);
      const raw = readFileSync(filePath, 'utf8');
      expect(raw).toContain('2026-12-03');
      expect(raw).toContain('v1.1');
      expect(raw).toContain('must be reviewed by qualified legal and tax counsel');
      for (const email of EXPECTED_EMAILS) {
        expect(raw, `${spec.file} thiếu email ${email}`).toContain(email);
      }
      for (const term of spec.mustContain) {
        expect(raw, `${spec.file} thiếu nội dung bắt buộc "${term}"`).toContain(term);
      }
    }
  });
});
