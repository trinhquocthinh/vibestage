import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_CATALOG_FILTER,
  extractCatalogCategories,
  filterPresetCatalog,
  formatCategoryLabel,
  type CatalogFilterState,
  type CatalogTierFilter,
} from '../domain/presetCatalogFilter.js';
import type { PresetCatalogItem } from '../domain/studioState.js';
import { loadPresetCatalog } from './loadPresetCatalog.js';
import type { StudioApiPort } from './ports/studioApiPort.js';

export { formatCategoryLabel, type CatalogTierFilter };

type PresetCatalogStatus = 'loading' | 'ready' | 'error';

export interface PresetCatalogSnapshot {
  readonly status: PresetCatalogStatus;
  readonly presets: readonly PresetCatalogItem[];
  readonly filter: CatalogFilterState;
  readonly errorMessage: string | null;
}

export function usePresetCatalog(apiPort: StudioApiPort, initialSnapshot?: PresetCatalogSnapshot) {
  const [status, setStatus] = useState<PresetCatalogStatus>(initialSnapshot?.status ?? 'loading');
  const [presets, setPresets] = useState<readonly PresetCatalogItem[]>(initialSnapshot?.presets ?? []);
  const [errorMessage, setErrorMessage] = useState<string | null>(initialSnapshot?.errorMessage ?? null);
  const [filter, setFilter] = useState<CatalogFilterState>(initialSnapshot?.filter ?? DEFAULT_CATALOG_FILTER);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (initialSnapshot && reloadTick === 0) return undefined;
    let active = true;
    void loadPresetCatalog(apiPort).then((outcome) => {
      if (!active) return;
      setStatus(outcome.status);
      setPresets(outcome.presets);
      setErrorMessage(outcome.errorMessage);
    });
    return () => {
      active = false;
    };
  }, [apiPort, initialSnapshot, reloadTick]);

  const categories = useMemo(() => extractCatalogCategories(presets), [presets]);
  const filteredPresets = useMemo(() => filterPresetCatalog(presets, filter), [presets, filter]);

  const onCategoryChange = useCallback((category: string) => setFilter((p) => ({ ...p, category })), []);
  const onTierChange = useCallback((tier: CatalogTierFilter) => setFilter((p) => ({ ...p, tier })), []);
  const onResetFilters = useCallback(() => setFilter(DEFAULT_CATALOG_FILTER), []);
  const onRetry = useCallback(() => {
    setStatus('loading');
    setErrorMessage(null);
    setReloadTick((tick) => tick + 1);
  }, []);

  return {
    status,
    presets,
    filteredPresets,
    categories,
    filter,
    errorMessage,
    onCategoryChange,
    onTierChange,
    onResetFilters,
    onRetry,
  };
}
