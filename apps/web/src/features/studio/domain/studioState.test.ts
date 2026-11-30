import { describe, expect, it } from 'vitest';
import {
  applyCatalogError,
  applyCatalogLoaded,
  applyParamChange,
  applyPublishFailure,
  applyPublishStart,
  applyPublishSuccess,
  applyTitleChange,
  createInitialStudioState,
  selectDefaultStudioPreset,
  validateDraftTitle,
  type PresetCatalogItem,
  type PublishedSceneSnapshot,
  type StudioSessionIdentity,
} from './studioState.js';

const TILT_PRESET: PresetCatalogItem = {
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
        { type: 'string', key: 'headline', label: 'Card Headline', defaultValue: 'Hello', maxLength: 56 },
      ],
    },
  ],
};

const ALT_PRESET: PresetCatalogItem = {
  ...TILT_PRESET,
  id: 'preset_alt',
  slug: 'glass-orbit',
  name: 'Glass Orbit',
};

const SESSION_USER: StudioSessionIdentity = {
  id: 'usr_dev_studio',
  email: 'studio@dev.vibestage.local',
  displayName: 'Dev studio',
  subscriptionPlan: 'free',
};

const PUBLISHED_SCENE: PublishedSceneSnapshot = {
  id: 'scn_001',
  title: 'Launch Hero',
  status: 'published',
  poster: {
    url: '/media/posters/scn_001.webp',
    r2Key: 'posters/scn_001.webp',
    contentHash: 'abc123',
    width: 1080,
    height: 1350,
    updatedAt: '2026-11-29T10:00:00.000Z',
  },
  updatedAt: '2026-11-29T10:00:00.000Z',
};

describe('studioState domain', () => {
  it('selectDefaultStudioPreset ưu tiên preferredPresetRef (id/slug), rồi 3d-tilt-card, fallback mẫu đầu và trả null khi rỗng', () => {
    expect(selectDefaultStudioPreset([])).toBeNull();
    expect(selectDefaultStudioPreset([ALT_PRESET])).toEqual(ALT_PRESET);
    expect(selectDefaultStudioPreset([ALT_PRESET, TILT_PRESET])).toEqual(TILT_PRESET);
    expect(selectDefaultStudioPreset([ALT_PRESET, TILT_PRESET], 'glass-orbit')).toEqual(ALT_PRESET);
    expect(selectDefaultStudioPreset([ALT_PRESET, TILT_PRESET], 'preset_alt')).toEqual(ALT_PRESET);
    expect(selectDefaultStudioPreset([ALT_PRESET, TILT_PRESET], 'unknown-slug')).toEqual(TILT_PRESET);
  });

  it('validateDraftTitle kiểm tra chuỗi rỗng, quá 100 ký tự và chuẩn hóa khoảng trắng', () => {
    expect(validateDraftTitle('   ')).toEqual({
      ok: false,
      error: 'Scene title is required.',
    });
    expect(validateDraftTitle('a'.repeat(101))).toEqual({
      ok: false,
      error: 'Scene title must be 100 characters or fewer.',
    });
    expect(validateDraftTitle('  Hero Card  ')).toEqual({
      ok: true,
      value: 'Hero Card',
    });
  });

  it('chuyển trạng thái đúng qua vòng đời loading -> ready/empty/error -> edit -> publish', () => {
    const initial = createInitialStudioState();
    expect(initial.status).toBe('loading');
    expect(initial.activePreset).toBeNull();

    const empty = applyCatalogLoaded(initial, [], {});
    expect(empty.status).toBe('empty');
    expect(empty.activePreset).toBeNull();

    const ready = applyCatalogLoaded(initial, [ALT_PRESET, TILT_PRESET], { headline: 'Hello' });
    expect(ready.status).toBe('ready');
    expect(ready.activePreset?.slug).toBe('3d-tilt-card');
    expect(ready.title).toBe('3D Glass Tilt Card');
    expect(ready.validParameters).toEqual({ headline: 'Hello' });
    expect(ready.draftInputs).toEqual({ headline: 'Hello' });

    const invalidTitle = applyTitleChange(ready, '  ');
    expect(invalidTitle.title).toBe('  ');
    expect(invalidTitle.titleError).toBe('Scene title is required.');

    const validTitle = applyTitleChange(invalidTitle, 'Launch Hero');
    expect(validTitle.title).toBe('Launch Hero');
    expect(validTitle.titleError).toBeNull();

    const editedInvalid = applyParamChange(
      validTitle,
      'headline',
      'x'.repeat(60),
      { headline: 'Hello' },
      { headline: 'Too long' },
    );
    expect(editedInvalid.draftInputs.headline).toBe('x'.repeat(60));
    expect(editedInvalid.validParameters.headline).toBe('Hello');
    expect(editedInvalid.fieldErrors.headline).toBe('Too long');

    const publishing = applyPublishStart(validTitle);
    expect(publishing.isPublishing).toBe(true);
    expect(publishing.publishError).toBeNull();

    const published = applyPublishSuccess(publishing, PUBLISHED_SCENE, SESSION_USER);
    expect(published.isPublishing).toBe(false);
    expect(published.sceneId).toBe('scn_001');
    expect(published.publishedScene).toEqual(PUBLISHED_SCENE);
    expect(published.sessionUser).toEqual(SESSION_USER);

    const failed = applyPublishFailure(publishing, 'ERR_INTERNAL: Failed');
    expect(failed.isPublishing).toBe(false);
    expect(failed.publishError).toBe('ERR_INTERNAL: Failed');

    const errored = applyCatalogError(initial, 'ERR_INTERNAL: Offline');
    expect(errored.status).toBe('error');
    expect(errored.loadError).toBe('ERR_INTERNAL: Offline');
  });
});
