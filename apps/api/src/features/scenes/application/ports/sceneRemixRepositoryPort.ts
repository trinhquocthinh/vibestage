import type { SceneParameterValueMap } from '@vibestage/contracts';
import type { ScenePresetRecord } from './scenePresetRepositoryPort.js';
import type { SceneRecord } from './sceneRepositoryPort.js';

export interface RemixSourceRecord {
  readonly scene: SceneRecord;
  readonly sourceOwnerPlan: 'free' | 'pro';
  readonly sourceOwnerAccountStatus: 'active' | 'suspended';
  readonly preset: ScenePresetRecord;
}

export interface PersistRemixSceneInput {
  readonly newSceneId: string;
  readonly remixRecordId: string;
  readonly sourceSceneId: string;
  readonly ownerId: string;
  readonly presetId: string;
  readonly schemaVersion: number;
  readonly title: string;
  readonly parameters: SceneParameterValueMap;
  readonly createdAt: string;
}

// Cổng trừu tượng đọc nguồn remix và ghi nguyên tử bản sao Scene + scene_remixes (SPEC-009, BR-033).
export interface SceneRemixRepositoryPort {
  findRemixSourceBySceneId(sceneId: string): Promise<RemixSourceRecord | null>;
  persistRemixScene(input: PersistRemixSceneInput): Promise<boolean>;
}
