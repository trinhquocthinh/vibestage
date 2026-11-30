import type { PresetCatalogItem } from '../domain/studioState.js';
import { formatStudioError } from './orchestrateStudioActions.js';
import type { StudioApiPort } from './ports/studioApiPort.js';

export interface CatalogLoadOutcome {
  readonly status: 'ready' | 'error';
  readonly presets: readonly PresetCatalogItem[];
  readonly errorMessage: string | null;
}

export async function loadPresetCatalog(apiPort: StudioApiPort): Promise<CatalogLoadOutcome> {
  try {
    const presets = await apiPort.listPresets();
    return { status: 'ready', presets, errorMessage: null };
  } catch (error: unknown) {
    return {
      status: 'error',
      presets: [],
      errorMessage: formatStudioError(error, 'ERR_INTERNAL: Unable to load preset catalog.'),
    };
  }
}
