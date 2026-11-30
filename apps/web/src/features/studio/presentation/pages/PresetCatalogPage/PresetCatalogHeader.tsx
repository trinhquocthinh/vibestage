import type { MouseEvent } from 'react';
import { navigateToAppRoute } from '@web/shared/routing/appRoute.js';
import './PresetCatalogHeader.css';

function handleSpaNav(event: MouseEvent<HTMLAnchorElement>, targetPath: string): void {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
  event.preventDefault();
  navigateToAppRoute(targetPath);
}

export function PresetCatalogHeader() {
  return (
    <header className="vs-catalog-header">
      <div className="vs-catalog-header__left">
        <a className="vs-catalog-header__brand" href="/" onClick={(e) => handleSpaNav(e, '/')}>
          <span className="vs-catalog-header__mark" aria-hidden="true">
            VS
          </span>
          <span>VibeStage</span>
        </a>
        <nav className="vs-catalog-header__nav" aria-label="Primary navigation">
          <a
            className="vs-catalog-header__link vs-catalog-header__link--active"
            href="/"
            aria-current="page"
            onClick={(e) => handleSpaNav(e, '/')}
          >
            Presets
          </a>
          <a className="vs-catalog-header__link" href="/studio" onClick={(e) => handleSpaNav(e, '/studio')}>
            Studio
          </a>
          <a className="vs-catalog-header__link" href="/status" onClick={(e) => handleSpaNav(e, '/status')}>
            System Status
          </a>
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
