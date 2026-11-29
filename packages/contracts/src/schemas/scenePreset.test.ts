import { describe, expect, it } from 'vitest';
import { SCENE_PRESET_STATUS } from '../enums/presetStatus.js';
import { SCENE_PRESET_TIER } from '../enums/presetTier.js';
import { SCENE_STATUS } from '../enums/sceneStatus.js';
import { type ParameterGroups } from './sceneParams.js';
import {
  HeroKeyframeSchema,
  ListScenePresetsQuerySchema,
  ListScenePresetsResponseSchema,
  ScenePresetSchema,
  ScenePresetSummarySchema,
} from './scenePreset.js';

function createValidParameterGroups(): ParameterGroups {
  return [
    {
      key: 'content',
      label: 'Nội dung',
      parameters: [
        { type: 'string', key: 'headline', label: 'Tiêu đề', defaultValue: 'VibeStage', maxLength: 80 },
      ],
    },
    {
      key: 'palette',
      label: 'Bảng màu',
      parameters: [{ type: 'color', key: 'accentColor', label: 'Màu nhấn', defaultValue: '#FF5500' }],
    },
    {
      key: 'lighting',
      label: 'Ánh sáng',
      parameters: [
        { type: 'number', key: 'lightIntensity', label: 'Độ sáng', defaultValue: 0.75, min: 0, max: 1 },
      ],
    },
  ];
}

function createValidHeroKeyframe() {
  return {
    cameraPosition: [0, 0.2, 4.2] as [number, number, number],
    cameraTarget: [0, 0, 0] as [number, number, number],
    fovDeg: 40,
    presetPose: { tiltX: 0.14, tiltY: -0.18 },
  };
}

function createValidPresetInput(overrides: Record<string, unknown> = {}) {
  return {
    id: 'preset_3d_tilt',
    slug: '3d-tilt-card',
    nameEn: '3D Glass Tilt Card',
    nameVi: 'Thẻ kính nghiêng 3D',
    category: 'profile-card',
    tier: SCENE_PRESET_TIER.FREE,
    status: SCENE_PRESET_STATUS.ACTIVE,
    licenseVerified: true,
    licenseSource: 'MIT — VibeStage Original',
    schemaVersion: 1,
    parameterGroups: createValidParameterGroups(),
    heroKeyframe: createValidHeroKeyframe(),
    createdAt: '2026-11-29T00:00:00.000Z',
    ...overrides,
  };
}

describe('ScenePresetSchema & DTO kho mẫu (BR-004, BR-005, BR-049)', () => {
  it('BR-004: từ chối preset active khi licenseVerified = false, cho phép draft hoặc active đã xác thực', () => {
    const activeUnverified = createValidPresetInput({
      status: SCENE_PRESET_STATUS.ACTIVE,
      licenseVerified: false,
    });
    const draftUnverified = createValidPresetInput({
      status: SCENE_PRESET_STATUS.DRAFT,
      licenseVerified: false,
    });
    const activeVerified = createValidPresetInput({
      status: SCENE_PRESET_STATUS.ACTIVE,
      licenseVerified: true,
    });

    expect(ScenePresetSchema.safeParse(activeUnverified).success).toBe(false);
    expect(ScenePresetSchema.safeParse(draftUnverified).success).toBe(true);
    expect(ScenePresetSchema.safeParse(activeVerified).success).toBe(true);
  });

  it('BR-005 & BR-049: kiểm tra HeroKeyframe hợp lệ, schemaVersion >= 1 và DTO phản hồi danh sách', () => {
    expect(HeroKeyframeSchema.safeParse(createValidHeroKeyframe()).success).toBe(true);
    expect(HeroKeyframeSchema.safeParse({ ...createValidHeroKeyframe(), fovDeg: 5 }).success).toBe(false);
    expect(ScenePresetSchema.safeParse(createValidPresetInput({ schemaVersion: 0 })).success).toBe(false);

    const summary = {
      id: 'preset_3d_tilt',
      slug: '3d-tilt-card',
      name: '3D Glass Tilt Card',
      category: 'profile-card',
      tier: SCENE_PRESET_TIER.FREE,
      status: SCENE_PRESET_STATUS.ACTIVE,
      schemaVersion: 1,
      thumbnailUrl: '/media/presets/3d-tilt-card.webp',
      parameterGroups: createValidParameterGroups(),
      heroKeyframe: createValidHeroKeyframe(),
    };

    expect(ScenePresetSummarySchema.safeParse(summary).success).toBe(true);
    expect(ListScenePresetsQuerySchema.safeParse({ tier: 'free', category: 'profile-card' }).success).toBe(
      true,
    );
    expect(ListScenePresetsQuerySchema.safeParse({ tier: 'invalid' }).success).toBe(false);
    expect(ListScenePresetsResponseSchema.safeParse({ items: [summary] }).success).toBe(true);
    expect(Object.values(SCENE_STATUS)).toEqual(['draft', 'published', 'archived_by_downgrade', 'suspended']);
  });
});
