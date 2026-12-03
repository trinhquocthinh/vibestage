import { handleSpaLinkClick, navigateToAppRoute } from '@web/shared/routing/appRoute.js';
import './PresetCatalogHeader.css';

const CATALOG_LINKS: ReadonlyArray<{
  readonly href: string;
  readonly label: string;
  readonly testId?: string;
  readonly active?: boolean;
}> = [
  { href: '/', label: 'Presets', active: true },
  { href: '/studio', label: 'Studio' },
  { href: '/builder', label: 'Stage Builder', testId: 'catalog-builder-link' },
  { href: '/settings', label: 'Settings', testId: 'catalog-settings-link' },
  { href: '/status', label: 'System Status' },
];

export function PresetCatalogHeader() {
  return (
    <header className="vs-catalog-header">
      <div className="vs-catalog-header__left">
        <a className="vs-catalog-header__brand" href="/" onClick={(e) => handleSpaLinkClick(e, '/')}>
          <span className="vs-catalog-header__mark" aria-hidden="true">
            VS
          </span>
          <span>VibeStage</span>
        </a>
        <nav className="vs-catalog-header__nav" aria-label="Primary navigation">
          {CATALOG_LINKS.map((item) => (
            <a
              key={item.href}
              className={`vs-catalog-header__link${item.active ? ' vs-catalog-header__link--active' : ''}`}
              href={item.href}
              aria-current={item.active ? 'page' : undefined}
              data-testid={item.testId}
              onClick={(e) => handleSpaLinkClick(e, item.href)}
            >
              {item.label}
            </a>
          ))}
        </nav>
      </div>
      <div className="vs-catalog-header__right">
        <span className="vs-catalog-header__quota">3/3 exports today</span>
        <button
          type="button"
          className="vs-catalog-btn-primary"
          data-testid="catalog-open-studio-btn"
          onClick={() => navigateToAppRoute('/studio')}
        >
          Open Studio
        </button>
      </div>
    </header>
  );
}
