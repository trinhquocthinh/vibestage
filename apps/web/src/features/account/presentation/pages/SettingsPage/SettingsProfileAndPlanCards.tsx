import { EN_SETTINGS_MESSAGES, type InterfaceLocale } from '@vibestage/contracts/i18n';
import { createWebTranslator } from '@web/shared/i18n/webI18n.js';
import { navigateToAppRoute } from '@web/shared/routing/appRoute.js';
import {
  computeInitials,
  type AccountStageStatsSummary,
} from '../../../application/orchestrateAccountSettings.js';
import type { AccountSessionUserView } from '../../../application/ports/accountSettingsPort.js';
import './SettingsCards.css';

interface SettingsProfileCardProps {
  readonly user: AccountSessionUserView;
  readonly locale: InterfaceLocale;
}

interface SettingsPlanCardProps {
  readonly user: AccountSessionUserView;
  readonly stats: AccountStageStatsSummary;
  readonly locale: InterfaceLocale;
  readonly proIntentRecorded: boolean;
  readonly upgradingPro: boolean;
  readonly proError: string | null;
  readonly onUpgradePro: () => void;
}

const COMPARE_ROWS = [
  ['compareExportsLabel', 'compareExportsFree', 'compareExportsPro'],
  ['compareBlocksLabel', 'compareBlocksFree', 'compareBlocksPro'],
  ['compareWebCodeLabel', 'compareWebCodeFree', 'compareWebCodePro'],
] as const;

// Thẻ 1 (S8): Hồ sơ chữ cái đầu (0 ảnh CDN ngoài theo BR-041) & Bộ chọn ngôn ngữ EN / VI v1.1.
export function SettingsProfileCard({ user, locale }: SettingsProfileCardProps) {
  const t = createWebTranslator(EN_SETTINGS_MESSAGES, locale);
  const initials = computeInitials(user.displayName);

  return (
    <section className="vs-set-card" data-testid="settings-profile-card">
      <div className="vs-set-profile-id">
        <span className="vs-set-monogram" aria-hidden="true">
          {initials}
        </span>
        <div>
          <h2 className="vs-set-card__title">{user.displayName}</h2>
          <p className="vs-set-muted vs-set-mono">{user.email}</p>
        </div>
      </div>
      <div className="vs-set-row-between vs-set-divider">
        <div>
          <h3 className="vs-set-card__title">{t('languageTitle')}</h3>
          <p className="vs-set-muted">{t('languageSubtitle')}</p>
        </div>
        <div className="vs-set-lang-group" role="group" aria-label={t('languageTitle')}>
          <button
            type="button"
            className={`vs-set-lang-btn${locale === 'en' ? ' vs-set-lang-btn--on' : ''}`}
            aria-pressed={locale === 'en'}
            data-testid="settings-lang-en"
            onClick={() => navigateToAppRoute('/settings?lang=en')}
          >
            {locale === 'en' ? t('languageEnActive') : 'EN'}
          </button>
          <button
            type="button"
            className={`vs-set-lang-btn${locale === 'vi' ? ' vs-set-lang-btn--on' : ''}`}
            aria-pressed={locale === 'vi'}
            data-testid="settings-lang-vi"
            onClick={() => navigateToAppRoute('/settings?lang=vi')}
          >
            {t('languageViSoon')}
          </button>
        </div>
      </div>
    </section>
  );
}

function StageStatsStrip({
  stats,
  locale,
}: {
  readonly stats: AccountStageStatsSummary;
  readonly locale: InterfaceLocale;
}) {
  const t = createWebTranslator(EN_SETTINGS_MESSAGES, locale);
  return (
    <div className="vs-set-stats" data-testid="settings-stats-grid">
      <div className="vs-set-stat">
        <span className="vs-set-stat__lbl">{t('statStageLabel')}</span>
        <span className="vs-set-stat__val">{stats.handle ? `@${stats.handle}` : t('statStageEmpty')}</span>
      </div>
      <div className="vs-set-stat">
        <span className="vs-set-stat__lbl">{t('statViewsLabel')}</span>
        <span className="vs-set-stat__val">{stats.profileViews.toLocaleString('en-US')}</span>
      </div>
      <div className="vs-set-stat">
        <span className="vs-set-stat__lbl">{t('statScenesLabel')}</span>
        <span className="vs-set-stat__val">{stats.sceneCount.toLocaleString('en-US')}</span>
      </div>
      <div className="vs-set-stat">
        <span className="vs-set-stat__lbl">{t('statRemixesLabel')}</span>
        <span className="vs-set-stat__val">{stats.totalRemixes.toLocaleString('en-US')}</span>
      </div>
    </div>
  );
}

// Thẻ 2 (S8): Gói hiện tại, thống kê cơ bản thật (SPEC-015), so sánh 3 dòng & nút fake-door Pro (F-28).
export function SettingsPlanCard(p: SettingsPlanCardProps) {
  const t = createWebTranslator(EN_SETTINGS_MESSAGES, p.locale);
  const isPro = p.user.subscriptionPlan === 'pro';

  return (
    <section className="vs-set-card" data-testid="settings-plan-card">
      <div className="vs-set-row-between">
        <div className="vs-set-plan-head">
          <h2 className="vs-set-card__title">{t('planTitle')}</h2>
          <span className="vs-set-pill">{isPro ? t('planBadgePro') : t('planBadgeFree')}</span>
        </div>
        {!isPro && !p.proIntentRecorded ? (
          <button
            type="button"
            className="vs-set-btn vs-set-btn--accent"
            disabled={p.upgradingPro}
            data-testid="settings-upgrade-pro-btn"
            onClick={p.onUpgradePro}
          >
            {p.upgradingPro ? t('upgradingButton') : t('upgradeButton')}
          </button>
        ) : null}
      </div>
      {p.proIntentRecorded ? (
        <div
          className="vs-set-banner vs-set-banner--success"
          role="status"
          data-testid="settings-pro-recorded-banner"
        >
          {t('proRecordedMessage')}
        </div>
      ) : null}
      {p.proError ? (
        <div className="vs-set-banner vs-set-banner--error" role="alert" data-testid="settings-pro-error">
          {p.proError}
        </div>
      ) : null}
      <StageStatsStrip stats={p.stats} locale={p.locale} />
      <ul className="vs-set-compare">
        {COMPARE_ROWS.map(([labelKey, freeKey, proKey]) => (
          <li key={labelKey}>
            <span>{t(labelKey)}</span>
            <span className="vs-set-muted vs-set-mono">{t(freeKey)}</span>
            <span className="vs-set-compare__pro">{t(proKey)}</span>
          </li>
        ))}
      </ul>
      <p className="vs-set-muted">{t('proLaunchFootnote')}</p>
    </section>
  );
}
