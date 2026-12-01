import type { HeroKeyframe, ParameterGroups } from '@vibestage/contracts';
import { describe, expect, it, vi } from 'vitest';
import { listActiveScenePresets } from './listActiveScenePresets.js';
import type { ScenePresetRecord, ScenePresetRepositoryPort } from './ports/scenePresetRepositoryPort.js';

const SAMPLE_GROUPS: ParameterGroups = [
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
      { type: 'number', key: 'lightIntensity', label: 'Light', defaultValue: 0.95, min: 0.2, max: 1.4 },
    ],
  },
];

const SAMPLE_KEYFRAME: HeroKeyframe = {
  cameraPosition: [0, 0, 5.4],
  cameraTarget: [0, 0, 0],
  fovDeg: 36,
};

function makePreset(overrides: Partial<ScenePresetRecord> & { id: string }): ScenePresetRecord {
  return {
    slug: `slug-${overrides.id}`,
    nameEn: `Preset ${overrides.id}`,
    nameVi: `Mẫu ${overrides.id}`,
    category: 'profile-card',
    tier: 'free',
    status: 'active',
    licenseVerified: true,
    licenseSource: 'MIT',
    schemaVersion: 1,
    parameterGroups: SAMPLE_GROUPS,
    heroKeyframe: SAMPLE_KEYFRAME,
    thumbnailUrl: null,
    createdAt: '2026-11-29T00:00:00.000Z',
    ...overrides,
  };
}

describe('listActiveScenePresets (SPEC-001)', () => {
  it('trả về danh sách items đã lọc bỏ draft/deprecated/chưa xác thực bản quyền và map sang DTO tóm tắt', async () => {
    const repository: ScenePresetRepositoryPort = {
      listAllPresets: vi
        .fn()
        .mockResolvedValue([
          makePreset({ id: 'preset_free', tier: 'free', status: 'active', licenseVerified: true }),
          makePreset({ id: 'preset_pro', tier: 'pro', status: 'active', licenseVerified: true }),
          makePreset({ id: 'preset_deprecated', tier: 'free', status: 'deprecated', licenseVerified: true }),
          makePreset({ id: 'preset_unverified', tier: 'free', status: 'active', licenseVerified: false }),
        ]),
      findPresetById: vi.fn(),
    };

    const allResult = await listActiveScenePresets({}, repository);
    expect(allResult.items).toHaveLength(2);
    expect(allResult.items.map((item) => item.id)).toEqual(['preset_free', 'preset_pro']);
    expect(allResult.items[0]?.name).toBe('Preset preset_free');

    const freeOnly = await listActiveScenePresets({ tier: 'free' }, repository);
    expect(freeOnly.items.map((item) => item.id)).toEqual(['preset_free']);
  });

  it('BR-049 & TC-071: ẩn mẫu có schemaVersion > 1 nhưng thiếu mắt xích chuyển đổi hợp lệ khỏi danh sách kích hoạt', async () => {
    const repository: ScenePresetRepositoryPort = {
      listAllPresets: vi
        .fn()
        .mockResolvedValue([
          makePreset({ id: 'preset_v1_ok', schemaVersion: 1 }),
          makePreset({ id: 'preset_broken_v2', schemaVersion: 2 }),
        ]),
      findPresetById: vi.fn(),
    };

    const result = await listActiveScenePresets({}, repository);
    expect(result.items.map((item) => item.id)).toEqual(['preset_v1_ok']);
  });
});
