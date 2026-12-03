import { EN_SETTINGS_MESSAGES, type InterfaceLocale } from '@vibestage/contracts/i18n';
import { createWebTranslator, resolveActiveWebLocale } from '@web/shared/i18n/webI18n.js';
import { handleSpaLinkClick } from '@web/shared/routing/appRoute.js';
import {
  computeInitials,
  type AccountSettingsViewState,
} from '../../../application/orchestrateAccountSettings.js';
import type { AccountSettingsPort } from '../../../application/ports/accountSettingsPort.js';
import { useAccountSettings } from '../../../application/useAccountSettings.js';
import { createHttpAccountSettingsAdapter } from '../../../infrastructure/httpAccountSettingsAdapter.js';
import './SettingsPage.css';
import { SettingsDangerZoneCard, SettingsExportCard } from './SettingsPrivacyCards.js';
import { SettingsPlanCard, SettingsProfileCard } from './SettingsProfileAndPlanCards.js';

const DEFAULT_PORT = createHttpAccountSettingsAdapter();
const SKELETON_CARDS = [0, 1, 2, 3] as const;

const TOP_LINKS = [
  ['/', 'navGallery'],
  ['/studio', 'navStudio'],
  ['/builder', 'navBuilder'],
  ['/settings', 'navSettings'],
] as const;

const FOOTER_LEGAL_LINKS = [
  ['/legal/terms', 'Terms of Service'],
  ['/legal/privacy', 'Privacy Policy'],
  ['/legal/license', 'Export License'],
  ['/legal/dmca', 'DMCA'],
  ['/legal/refund', 'Refund & Grace'],
] as const;

interface SettingsPageProps {
  readonly search?: string;
  readonly port?: AccountSettingsPort;
  readonly initialState?: AccountSettingsViewState;
}

function SettingsTopbar(p: {
  readonly locale: InterfaceLocale;
  readonly initials: string | null;
  readonly signingOut: boolean;
  readonly onSignOut: () => void;
}) {
  const t = createWebTranslator(EN_SETTINGS_MESSAGES, p.locale);
  return (
    <header className="vs-set-topbar">
      <div className="vs-set-topbar__in">
        <a className="vs-set-brand" href="/" onClick={(e) => handleSpaLinkClick(e, '/')}>
          <span className="vs-set-brand__mark" aria-hidden="true" />
          <span>VibeStage</span>
        </a>
        <nav className="vs-set-nav" aria-label="Primary navigation">
          {TOP_LINKS.map(([href, key]) => {
            const active = href === '/settings';
            return (
              <a
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={`vs-set-nav-link${active ? ' vs-set-nav-link--on' : ''}`}
                onClick={(e) => handleSpaLinkClick(e, href)}
              >
                {t(key)}
              </a>
            );
          })}
        </nav>
        <div className="vs-set-top-right">
          {p.initials ? (
            <span className="vs-set-initials-pill" aria-hidden="true">
              {p.initials}
            </span>
          ) : null}
          <button
            type="button"
            className="vs-set-btn"
            disabled={p.signingOut}
            data-testid="settings-signout-btn"
            onClick={p.onSignOut}
          >
            {p.signingOut ? t('signingOutButton') : t('signOutButton')}
          </button>
        </div>
      </div>
    </header>
  );
}

function SettingsBody(p: {
  readonly locale: InterfaceLocale;
  readonly s: ReturnType<typeof useAccountSettings>;
}) {
  const t = createWebTranslator(EN_SETTINGS_MESSAGES, p.locale);
  const { s } = p;
  if (s.viewState.status === 'loading' || s.viewState.status === 'unauthenticated') {
    return (
      <div aria-busy="true" aria-label={t('loadingAriaLabel')} data-testid="settings-loading">
        {SKELETON_CARDS.map((i) => (
          <div key={i} className="vs-set-skeleton" data-testid="settings-skeleton-card" />
        ))}
      </div>
    );
  }
  if (s.viewState.status === 'error') {
    return (
      <section className="vs-set-card" role="alert" data-testid="settings-error">
        <h2 className="vs-set-card__title">{t('loadErrorTitle')}</h2>
        <p className="vs-set-muted">{s.viewState.message}</p>
        <button type="button" className="vs-set-btn vs-set-btn--accent" onClick={s.retry}>
          {t('retryButton')}
        </button>
      </section>
    );
  }
  return (
    <>
      <SettingsProfileCard user={s.viewState.user} locale={p.locale} />
      <SettingsPlanCard
        user={s.viewState.user}
        stats={s.viewState.stats}
        locale={p.locale}
        proIntentRecorded={s.viewState.proIntentRecorded}
        upgradingPro={s.upgradingPro}
        proError={s.proError}
        onUpgradePro={() => void s.handleUpgradePro()}
      />
      <SettingsExportCard
        locale={p.locale}
        exporting={s.exporting}
        feedback={s.exportFeedback}
        onExport={() => void s.handleExport()}
      />
      <SettingsDangerZoneCard
        locale={p.locale}
        confirmationText={s.deleteConfirm}
        deleting={s.deleting}
        errorMessage={s.deleteError}
        onConfirmationChange={s.setDeleteConfirm}
        onDelete={() => void s.handleDelete()}
      />
    </>
  );
}

// Màn hình S8 Cài đặt Tài khoản (/settings): 4 thẻ dọc bám sát Stitch S8 Dark Obsidian Studio (E5-S2-T2).
export function SettingsPage({ search = '', port = DEFAULT_PORT, initialState }: SettingsPageProps) {
  const locale = resolveActiveWebLocale(search);
  const t = createWebTranslator(EN_SETTINGS_MESSAGES, locale);
  const s = useAccountSettings(port, locale, initialState);
  const initials = s.viewState.status === 'ready' ? computeInitials(s.viewState.user.displayName) : null;

  return (
    <div className="vs-set-page" data-theme="dark" data-testid="settings-page">
      <SettingsTopbar
        locale={locale}
        initials={initials}
        signingOut={s.signingOut}
        onSignOut={() => void s.handleSignOut()}
      />
      <main className="vs-set-main">
        <div>
          <h1 className="vs-set-title">{t('pageTitle')}</h1>
          <p className="vs-set-muted">{t('pageSubtitle')}</p>
        </div>
        <SettingsBody locale={locale} s={s} />
        <footer className="vs-set-footer">
          <nav className="vs-set-footer__nav" aria-label="Legal links">
            {FOOTER_LEGAL_LINKS.map(([href, label]) => (
              <a
                key={href}
                href={href}
                className="vs-set-footer__link"
                onClick={(e) => handleSpaLinkClick(e, href)}
              >
                {label}
              </a>
            ))}
          </nav>
        </footer>
      </main>
    </div>
  );
}
