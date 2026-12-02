import type { SceneDto, ScenePresetSummaryDto } from '@vibestage/contracts';
import { describe, expect, it, vi } from 'vitest';
import { loadInitialStudioCatalog } from './orchestrateStudioActions.js';
import type { StudioApiPort } from './ports/studioApiPort.js';

const PRESET: ScenePresetSummaryDto = {
  id: 'preset_3d_tilt',
  slug: '3d-tilt-card',
  name: '3D Glass Tilt Card',
  category: 'profile-card',
  tier: 'free',
  status: 'active',
  schemaVersion: 1,
  thumbnailUrl: null,
  heroKeyframe: { cameraPosition: [0, 0, 5.4], cameraTarget: [0, 0, 0], fovDeg: 36 },
  parameterGroups: [
    {
      key: 'copy',
      label: 'Copy',
      parameters: [
        { type: 'string', key: 'headline', label: 'Headline', defaultValue: 'Hello', maxLength: 56 },
      ],
    },
    {
      key: 'palette',
      label: 'Palette',
      parameters: [{ type: 'color', key: 'accentColor', label: 'Accent', defaultValue: '#FF5500' }],
    },
    {
      key: 'lighting',
      label: 'Lighting',
      parameters: [
        { type: 'number', key: 'lightIntensity', label: 'Light', defaultValue: 0.9, min: 0.2, max: 1.4 },
      ],
    },
  ],
};

const PRO_PRESET: ScenePresetSummaryDto = {
  ...PRESET,
  id: 'preset_cube_showcase',
  slug: '3d-cube-showcase',
  name: 'Interactive 3D Cube Showcase',
  tier: 'pro',
};

const PARAMS = { headline: 'After Terms', accentColor: '#FF5500', lightIntensity: 0.9 };
const USER = {
  id: 'usr_1',
  email: 'minh@studio.example',
  displayName: 'Minh',
  subscriptionPlan: 'free' as const,
};
const DRAFT: SceneDto = {
  id: 'scn_draft_1',
  ownerId: USER.id,
  presetId: PRESET.id,
  schemaVersion: 1,
  title: 'Saved From Onboarding',
  parameters: PARAMS,
  cornerSignatureMode: 'platform_badge',
  customSignatureHandle: null,
  allowRemix: true,
  status: 'draft',
  remixCount: 0,
  poster: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

const makeApi = (
  presets: readonly ScenePresetSummaryDto[] = [PRESET],
  user: typeof USER | null = USER,
): StudioApiPort => ({
  listPresets: vi.fn(async () => presets),
  getSessionUser: vi.fn(async () => user),
  getSceneById: vi.fn(async () => DRAFT),
  createDraftScene: vi.fn(async () => DRAFT),
  publishSceneWithPoster: vi.fn(async () => DRAFT),
  unpublishScene: vi.fn(async () => DRAFT),
});

describe('restoreStudioDraft (E3-S1-T2b)', () => {
  it('khôi phục bản nháp từ handoff hoặc cảnh báo ERR_PRO_PLAN_REQUIRED (TC-008)', async () => {
    const restored = await loadInitialStudioCatalog(makeApi(), '3d-tilt-card', {
      handoff: {
        presetId: PRESET.id,
        presetSlug: PRESET.slug,
        title: 'Saved From Onboarding',
        parameters: PARAMS,
        promotedScene: DRAFT,
        draftPromotionWarning: null,
      },
    });
    expect(restored.sceneId).toBe(DRAFT.id);
    expect(restored.title).toBe('Saved From Onboarding');
    expect(restored.validParameters.headline).toBe('After Terms');
    expect(restored.publishedScene?.status).toBe('draft');
    expect(restored.handoffNotice).toBeNull();

    const proWarn = await loadInitialStudioCatalog(makeApi([PRESET, PRO_PRESET]), '3d-cube-showcase', {
      handoff: {
        presetId: PRO_PRESET.id,
        presetSlug: PRO_PRESET.slug,
        title: 'Pro Tryout',
        parameters: PARAMS,
        promotedScene: null,
        draftPromotionWarning: 'ERR_PRO_PLAN_REQUIRED',
      },
    });
    expect(proWarn.sceneId).toBeNull();
    expect(proWarn.handoffNotice).toContain('ERR_PRO_PLAN_REQUIRED');
  });

  it('tự lưu nháp khi thành viên cũ quay về từ OAuth và giữ nháp tạm cho guest', async () => {
    const onConsume = vi.fn();
    const existingMemberApi = makeApi([PRESET], USER);
    const saved = await loadInitialStudioCatalog(existingMemberApi, '3d-tilt-card', {
      transientDraft: {
        presetId: PRESET.id,
        presetSlug: PRESET.slug,
        presetName: PRESET.name,
        presetTier: 'free',
        title: 'Returning Member Draft',
        parameters: PARAMS,
        savedAtMs: Date.now(),
      },
      onConsumeTransientDraft: onConsume,
    });
    expect(onConsume).toHaveBeenCalledTimes(1);
    expect(existingMemberApi.createDraftScene).toHaveBeenCalledTimes(1);
    expect(saved.sceneId).toBe(DRAFT.id);

    const guestConsume = vi.fn();
    const guestState = await loadInitialStudioCatalog(makeApi([PRESET], null), '3d-tilt-card', {
      transientDraft: {
        presetId: PRESET.id,
        presetSlug: PRESET.slug,
        presetName: PRESET.name,
        presetTier: 'free',
        title: 'Guest Back Draft',
        parameters: PARAMS,
        savedAtMs: Date.now(),
      },
      onConsumeTransientDraft: guestConsume,
    });
    expect(guestConsume).not.toHaveBeenCalled();
    expect(guestState.title).toBe('Guest Back Draft');
  });

  it('SPEC-020: tự nâng cấp transientDraft từ schemaVersion=1 sang schemaVersion=2 của mẫu hiện hành khi khôi phục', async () => {
    const presetV2: ScenePresetSummaryDto = { ...PRESET, schemaVersion: 2 };
    const guestState = await loadInitialStudioCatalog(makeApi([presetV2], null), '3d-tilt-card', {
      transientDraft: {
        presetId: presetV2.id,
        presetSlug: presetV2.slug,
        presetName: presetV2.name,
        presetTier: 'free',
        schemaVersion: 1,
        title: 'V1 Guest Draft',
        parameters: { headline: 'Migrated Headline', accentColor: '#22D3EE', glow: 1.25 },
        savedAtMs: Date.now(),
      },
      presetMigrations: {
        preset_3d_tilt: [
          {
            fromVersion: 1,
            toVersion: 2,
            migrate: ({ glow, ...rest }) => ({
              ...rest,
              lightIntensity: typeof glow === 'number' ? glow : 0.9,
            }),
          },
        ],
      },
    });
    expect(guestState.validParameters).toEqual({
      headline: 'Migrated Headline',
      accentColor: '#22D3EE',
      lightIntensity: 1.25,
    });
  });
});
