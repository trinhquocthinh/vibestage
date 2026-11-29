import type { HeroKeyframe, ParameterGroups, ScenePresetStatus, ScenePresetTier } from '@vibestage/contracts';

export interface ScenePresetRecord {
  readonly id: string;
  readonly slug: string;
  readonly nameEn: string;
  readonly nameVi: string;
  readonly category: string;
  readonly tier: ScenePresetTier;
  readonly status: ScenePresetStatus;
  readonly licenseVerified: boolean;
  readonly licenseSource: string;
  readonly schemaVersion: number;
  readonly parameterGroups: ParameterGroups;
  readonly heroKeyframe: HeroKeyframe;
  readonly thumbnailUrl: string | null;
  readonly createdAt: string;
}

// Cổng trừu tượng truy vấn kho mẫu cảnh ScenePreset (04-sdd.md §2).
export interface ScenePresetRepositoryPort {
  listAllPresets(): Promise<readonly ScenePresetRecord[]>;
  findPresetById(presetId: string): Promise<ScenePresetRecord | null>;
}
