import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { AccountSettingsViewState } from '../../../application/orchestrateAccountSettings.js';
import { SettingsPage } from './SettingsPage.js';

const READY_STATE: AccountSettingsViewState = {
  status: 'ready',
  user: {
    id: 'usr_1',
    email: 'minh@studio.dev',
    displayName: 'Minh Tran',
    avatarUrl: null,
    subscriptionPlan: 'free',
    preferredLocale: 'en',
    createdAt: '2026-12-01T00:00:00.000Z',
  },
  stats: {
    handle: 'minh-design',
    profileViews: 1248,
    sceneCount: 4,
    totalRemixes: 19,
    activeBlockCount: 3,
  },
  proIntentRecorded: false,
};

describe('SettingsPage (S8 /settings, DC §5 S8, F-28, BR-043, BR-044)', () => {
  it('hiển thị đủ 4 thẻ dọc (Profile + Language, Plan + Stats + Fake-door Pro, Export JSON, Danger Zone) và không dùng ảnh avatar CDN', () => {
    const html = renderToStaticMarkup(<SettingsPage initialState={READY_STATE} />);
    expect(html).toContain('Account Settings');
    expect(html).toContain('Minh Tran');
    expect(html).toContain('minh@studio.dev');
    expect(html).toContain('MT');
    expect(html).toContain('FREE PLAN');
    expect(html).toContain('@minh-design');
    expect(html).toContain('1,248');
    expect(html).toContain('Upgrade to Pro — $9/mo');
    expect(html).toContain('Download JSON Export');
    expect(html).toContain('vibestage-account-export.json');
    expect(html).toContain('Delete Account Permanently');
    expect(html).not.toContain('<img');
  });

  it('hiển thị thông báo priority list khi proIntentRecorded=true', () => {
    const html = renderToStaticMarkup(
      <SettingsPage initialState={{ ...READY_STATE, proIntentRecorded: true }} />,
    );
    expect(html).toContain('Pro plan is opening soon — you are on the priority list.');
    expect(html).not.toContain('data-testid="settings-upgrade-pro-btn"');
  });

  it('hiển thị 4 thẻ skeleton khi đang tải và cảnh báo kèm nút Retry khi lỗi API', () => {
    const loadingHtml = renderToStaticMarkup(<SettingsPage initialState={{ status: 'loading' }} />);
    expect(loadingHtml).toContain('data-testid="settings-loading"');
    expect((loadingHtml.match(/data-testid="settings-skeleton-card"/g) ?? []).length).toBe(4);

    const errHtml = renderToStaticMarkup(
      <SettingsPage initialState={{ status: 'error', message: 'Upstream unavailable' }} />,
    );
    expect(errHtml).toContain('data-testid="settings-error"');
    expect(errHtml).toContain('Upstream unavailable');
    expect(errHtml).toContain('Retry');
  });

  it('hiển thị nhãn EN (không gắn Active) khi ?lang=vi và EN (Active) khi ?lang=en', () => {
    const enHtml = renderToStaticMarkup(<SettingsPage search="?lang=en" initialState={READY_STATE} />);
    expect(enHtml).toContain('>EN (Active)</button>');

    const viHtml = renderToStaticMarkup(<SettingsPage search="?lang=vi" initialState={READY_STATE} />);
    expect(viHtml).toContain('>EN</button>');
    expect(viHtml).not.toContain('>EN (Active)</button>');
  });
});
