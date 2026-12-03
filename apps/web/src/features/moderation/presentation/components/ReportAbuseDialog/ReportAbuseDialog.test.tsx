import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ReportAbuseDialog } from './ReportAbuseDialog.js';

describe('ReportAbuseDialog (S5, SPEC-013, BR-046)', () => {
  it('hiển thị đầy đủ 4 lý do báo cáo, ô details <= 500 ký tự có bộ đếm và nút đóng có aria-label', () => {
    const html = renderToStaticMarkup(
      <ReportAbuseDialog isOpen targetHandle="minh-design" locale="en" onClose={vi.fn()} />,
    );

    expect(html).toContain('data-testid="report-abuse-dialog"');
    expect(html).toContain('aria-describedby="vs-report-dialog-desc"');
    expect(html).toContain('id="vs-report-dialog-desc"');
    expect(html).toContain('Report this stage');
    expect(html).toContain('@minh-design');
    expect(html).toContain('Phishing or malicious links');
    expect(html).toContain('Copyright or IP infringement');
    expect(html).toContain('Illegal or harmful content');
    expect(html).toContain('Impersonation or fake identity');
    expect(html).toContain('0 / 500');
    expect(html).toContain('aria-label="Close report dialog"');
    expect(html).toContain('Submit report');
  });

  it('không render DOM hộp thoại khi isOpen=false', () => {
    const html = renderToStaticMarkup(
      <ReportAbuseDialog isOpen={false} targetHandle="minh-design" locale="en" onClose={vi.fn()} />,
    );
    expect(html).toBe('');
  });
});
