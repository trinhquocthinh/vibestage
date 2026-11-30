import { describe, expect, it } from 'vitest';
import { applyPresetSelection } from './applyPresetSelection.js';
import {
  applyCatalogLoaded,
  applyPublishSuccess,
  createInitialStudioState,
  type PresetCatalogItem,
} from './studioState.js';

const PRESET_TILT: PresetCatalogItem = {
  id: 'preset_3d_tilt',
  slug: '3d-tilt-card',
  name: '3D Glass Tilt Card',
  category: 'profile-card',
  tier: 'free',
  status: 'active',
  schemaVersion: 1,
  thumbnailUrl: null,
  parameterGroups: [
    {
      key: 'copy',
      label: 'Copy',
      parameters: [
        { type: 'string', key: 'headline', label: 'Headline', defaultValue: 'Hello', maxLength: 56 },
      ],
    },
  ],
};

const PRESET_WIN95: PresetCatalogItem = {
  id: 'preset_win95_card',
  slug: 'win95-nostalgia-card',
  name: 'Win95 Nostalgia Card',
  category: 'retro-ui',
  tier: 'free',
  status: 'active',
  schemaVersion: 1,
  thumbnailUrl: null,
  parameterGroups: [
    {
      key: 'window',
      label: 'Window Copy',
      parameters: [
        {
          type: 'string',
          key: 'windowTitle',
          label: 'Window Title',
          defaultValue: 'VIBESTAGE_95.EXE',
          maxLength: 32,
        },
      ],
    },
  ],
};

describe('applyPresetSelection', () => {
  it('chuyển activePreset sang mẫu mới và đặt lại sceneId, publishedScene, title và tham số mặc định', () => {
    const loaded = applyCatalogLoaded(createInitialStudioState(), [PRESET_TILT, PRESET_WIN95], {
      headline: 'Hello',
    });
    const published = applyPublishSuccess(
      loaded,
      {
        id: 'scn_prev',
        title: 'Published Tilt',
        status: 'published',
        poster: null,
        updatedAt: '2026-11-29T10:00:00.000Z',
      },
      null,
    );

    const switched = applyPresetSelection(published, PRESET_WIN95, {
      windowTitle: 'VIBESTAGE_95.EXE',
    });

    expect(switched.activePreset).toEqual(PRESET_WIN95);
    expect(switched.sceneId).toBeNull();
    expect(switched.publishedScene).toBeNull();
    expect(switched.title).toBe('Win95 Nostalgia Card');
    expect(switched.titleError).toBeNull();
    expect(switched.publishError).toBeNull();
    expect(switched.fieldErrors).toEqual({});
    expect(switched.validParameters).toEqual({ windowTitle: 'VIBESTAGE_95.EXE' });
    expect(switched.draftInputs).toEqual({ windowTitle: 'VIBESTAGE_95.EXE' });
  });
});
