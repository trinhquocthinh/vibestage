import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { AdminAbuseReportView } from '../../../application/ports/moderationPort.js';
import { AdminModerationPage } from './AdminModerationPage.js';

const SAMPLE_REPORT: AdminAbuseReportView = {
  id: 'rep_101',
  targetType: 'stage_profile',
  targetId: 'stg_101',
  reason: 'phishing',
  details: 'Contains spoofed checkout link.',
  status: 'open',
  resolutionNote: null,
  resolvedByAdminEmail: null,
  createdAt: '2026-12-03T08:00:00.000Z',
  resolvedAt: null,
  targetLabel: 'phish-studio',
  targetStatus: 'published',
  targetOwnerId: 'usr_101',
  targetOwnerAccountStatus: 'active',
  slaDeadlineAt: '2026-12-04T08:00:00.000Z',
};

describe('AdminModerationPage (S9, DC §5 S9, SPEC-013, SPEC-019)', () => {
  it('hiển thị đủ topbar 4 tab, bảng hàng đợi SLA 24h, liên kết /stages/:handle và nút Suspend/Dismiss/Suspend Account/Revoke Handle', () => {
    const html = renderToStaticMarkup(
      <AdminModerationPage
        initialState={{ status: 'ready', items: [SAMPLE_REPORT] }}
        nowMs={Date.parse('2026-12-03T12:00:00.000Z')}
      />,
    );

    expect(html).toContain('Abuse Queue');
    expect(html).toContain('Quota Policies');
    expect(html).toContain('Weekly Funnel');
    expect(html).toContain('Audit Log');
    expect(html).toContain('Abuse Report Queue');
    expect(html).toContain('phish-studio');
    expect(html).toContain('Contains spoofed checkout link.');
    expect(html).toContain('href="/stages/phish-studio"');
    expect(html).toContain('Suspend Target');
    expect(html).toContain('Dismiss Report');
    expect(html).toContain('Suspend Account');
    expect(html).toContain('Revoke Handle');
    expect(html).toContain('20h 00m left');
  });

  it('hiển thị trạng thái rỗng sạch khi 0 open reports', () => {
    const html = renderToStaticMarkup(<AdminModerationPage initialState={{ status: 'ready', items: [] }} />);
    expect(html).toContain('data-testid="admin-moderation-empty"');
    expect(html).toContain('All abuse reports have been resolved');
  });

  it('hiển thị đúng 5 hàng skeleton khi đang tải dữ liệu', () => {
    const html = renderToStaticMarkup(<AdminModerationPage initialState={{ status: 'loading' }} />);
    expect(html).toContain('data-testid="admin-moderation-loading"');
    expect((html.match(/data-testid="admin-moderation-skeleton-row"/g) ?? []).length).toBe(5);
  });

  it('hiển thị màn hình 403 tối giản không lộ bảng dữ liệu khi thiếu/sai quyền Admin', () => {
    const html = renderToStaticMarkup(
      <AdminModerationPage initialState={{ status: 'forbidden', code: 'ERR_FORBIDDEN_ADMIN_ONLY' }} />,
    );
    expect(html).toContain('data-testid="admin-moderation-forbidden"');
    expect(html).toContain('Administrator access required');
    expect(html).toContain('403 · ERR_FORBIDDEN_ADMIN_ONLY');
    expect(html).not.toContain('Suspend Target');
    expect(html).not.toContain('data-testid="admin-moderation-table"');
  });

  it('hiển thị cảnh báo lỗi kèm nút Retry khi lỗi kết nối API', () => {
    const html = renderToStaticMarkup(
      <AdminModerationPage initialState={{ status: 'error', message: 'Temporary upstream timeout' }} />,
    );
    expect(html).toContain('data-testid="admin-moderation-error"');
    expect(html).toContain('Temporary upstream timeout');
    expect(html).toContain('Retry');
  });
});
