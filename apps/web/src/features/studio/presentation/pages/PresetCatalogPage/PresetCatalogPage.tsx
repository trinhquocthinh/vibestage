import { useMemo } from 'react';
import {
  buildStudioPresetPath,
  handleSpaLinkClick,
  navigateToAppRoute,
} from '@web/shared/routing/appRoute.js';
import { SegmentedControl, type SegmentedOption } from '@web/shared/ui/SegmentedControl.js';
import type { PresetCatalogItem } from '../../../application/orchestrateStudioActions.js';
import {
  formatCategoryLabel,
  usePresetCatalog,
  type CatalogTierFilter,
  type PresetCatalogSnapshot,
} from '../../../application/usePresetCatalog.js';
import { createHttpStudioApiAdapter } from '../../../infrastructure/httpStudioApiAdapter.js';
import { PresetCatalogCard } from './PresetCatalogCard.js';
import { PresetCatalogHeader } from './PresetCatalogHeader.js';
import './PresetCatalogPage.css';

const TIER_OPTIONS: readonly SegmentedOption<CatalogTierFilter>[] = [
  { value: 'all', label: 'All', testId: 'catalog-tier-all' },
  { value: 'free', label: 'Free', testId: 'catalog-tier-free' },
  { value: 'pro', label: 'Pro', testId: 'catalog-tier-pro' },
];

const SKELETON_SLOTS = [1, 2, 3, 4, 5, 6] as const;
const CATALOG_LEGAL_LINKS = [
  ['/legal', 'Legal Center'],
  ['/legal/terms', 'Terms'],
  ['/legal/privacy', 'Privacy'],
  ['/legal/license', 'License'],
  ['/legal/dmca', 'DMCA'],
] as const;

interface PresetCatalogPageProps {
  readonly initialSnapshot?: PresetCatalogSnapshot | undefined;
}

function CatalogSkeletonGrid() {
  return (
    <section
      className="vs-catalog-grid"
      data-testid="catalog-skeleton-grid"
      aria-label="Loading presets"
      aria-busy="true"
    >
      {SKELETON_SLOTS.map((slot) => (
        <div key={slot} className="vs-catalog-card vs-catalog-card--skeleton" aria-hidden="true">
          <div className="vs-catalog-card__media vs-skeleton-block" />
          <div className="vs-catalog-card__body">
            <div className="vs-skeleton-line vs-skeleton-line--short" />
            <div className="vs-skeleton-line" />
            <div className="vs-skeleton-line vs-skeleton-line--btn" />
          </div>
        </div>
      ))}
    </section>
  );
}

function CatalogGridSection(props: {
  readonly status: 'loading' | 'ready' | 'error';
  readonly filteredPresets: readonly PresetCatalogItem[];
  readonly errorMessage: string | null;
  readonly onOpenPreset: (preset: PresetCatalogItem) => void;
  readonly onResetFilters: () => void;
  readonly onRetry: () => void;
}) {
  if (props.status === 'loading') return <CatalogSkeletonGrid />;
  if (props.status === 'error') {
    return (
      <section className="vs-catalog-error" role="alert" data-testid="catalog-error-panel">
        <h2 className="vs-catalog-error__title">Unable to load preset catalog</h2>
        <p className="vs-catalog-error__code">{props.errorMessage}</p>
        <button
          type="button"
          className="vs-catalog-btn-primary"
          data-testid="catalog-retry-btn"
          onClick={props.onRetry}
        >
          Retry catalog load
        </button>
      </section>
    );
  }
  if (props.filteredPresets.length === 0) {
    return (
      <section className="vs-catalog-empty" data-testid="catalog-empty-panel">
        <h2 className="vs-catalog-empty__title">No presets match this filter</h2>
        <p className="vs-catalog-empty__text">
          Clear the active category or plan filter to explore all launch-ready visual presets.
        </p>
        <button
          type="button"
          className="vs-catalog-btn-secondary"
          data-testid="catalog-reset-filters-btn"
          onClick={props.onResetFilters}
        >
          View all presets
        </button>
      </section>
    );
  }
  return (
    <section className="vs-catalog-grid" aria-label="Scene presets">
      {props.filteredPresets.map((preset) => (
        <PresetCatalogCard key={preset.id} preset={preset} onOpenPreset={props.onOpenPreset} />
      ))}
    </section>
  );
}

function CatalogFilterBar(props: {
  readonly categoryChips: readonly string[];
  readonly activeCategory: string;
  readonly activeTier: CatalogTierFilter;
  readonly shownCount: number;
  readonly totalCount: number;
  readonly onCategoryChange: (category: string) => void;
  readonly onTierChange: (tier: CatalogTierFilter) => void;
}) {
  return (
    <section className="vs-catalog-filters" aria-label="Filter scene presets">
      <div className="vs-catalog-chips" role="group" aria-label="Category filter">
        {props.categoryChips.map((category) => {
          const active = props.activeCategory === category;
          return (
            <button
              key={category}
              type="button"
              aria-pressed={active}
              data-testid={`catalog-category-${category}`}
              className={`vs-catalog-chip${active ? ' vs-catalog-chip--active' : ''}`}
              onClick={() => props.onCategoryChange(category)}
            >
              {formatCategoryLabel(category)}
            </button>
          );
        })}
      </div>
      <div className="vs-catalog-filters__right">
        <SegmentedControl
          ariaLabel="Filter presets by plan tier"
          options={TIER_OPTIONS}
          value={props.activeTier}
          compact
          onChange={props.onTierChange}
        />
        <span className="vs-catalog-count" data-testid="catalog-result-count">
          Showing {props.shownCount} of {props.totalCount} presets
        </span>
      </div>
    </section>
  );
}

function CatalogLegalFooter() {
  return (
    <footer className="vs-catalog-footer">
      <nav className="vs-catalog-footer__nav" aria-label="Legal and trust links">
        {CATALOG_LEGAL_LINKS.map(([href, label]) => (
          <a
            key={href}
            href={href}
            className="vs-catalog-footer__link"
            onClick={(e) => handleSpaLinkClick(e, href)}
          >
            {label}
          </a>
        ))}
      </nav>
    </footer>
  );
}

export function PresetCatalogPage({ initialSnapshot }: PresetCatalogPageProps) {
  const apiPort = useMemo(() => createHttpStudioApiAdapter(), []);
  const catalog = usePresetCatalog(apiPort, initialSnapshot);
  const categoryChips = useMemo(() => ['all', ...catalog.categories], [catalog.categories]);

  return (
    <div className="vs-catalog-page" data-theme="dark">
      <PresetCatalogHeader />
      <main className="vs-catalog-main">
        <section className="vs-catalog-hero" aria-labelledby="catalog-hero-heading">
          <h1 id="catalog-hero-heading" className="vs-catalog-hero__title">
            Tune one 3D scene. Ship launch visuals in under 60 seconds.
          </h1>
          <p className="vs-catalog-hero__subtitle">
            Customize interactive WebGL presets, lock a crisp hero keyframe, and download single launch cards
            or synchronized Carousel ZIP packs without signing up first.
          </p>
          <div className="vs-catalog-hero__actions">
            <button
              type="button"
              className="vs-catalog-btn-primary"
              data-testid="catalog-hero-cta"
              onClick={() => navigateToAppRoute(buildStudioPresetPath('3d-tilt-card'))}
            >
              Customize 3D Tilt Card
            </button>
          </div>
        </section>
        <CatalogFilterBar
          categoryChips={categoryChips}
          activeCategory={catalog.filter.category}
          activeTier={catalog.filter.tier}
          shownCount={catalog.filteredPresets.length}
          totalCount={catalog.presets.length}
          onCategoryChange={catalog.onCategoryChange}
          onTierChange={catalog.onTierChange}
        />
        <CatalogGridSection
          status={catalog.status}
          filteredPresets={catalog.filteredPresets}
          errorMessage={catalog.errorMessage}
          onOpenPreset={(preset) => navigateToAppRoute(buildStudioPresetPath(preset.slug))}
          onResetFilters={catalog.onResetFilters}
          onRetry={catalog.onRetry}
        />
      </main>
      <CatalogLegalFooter />
    </div>
  );
}
