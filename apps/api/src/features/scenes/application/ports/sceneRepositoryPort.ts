import type { CornerSignatureMode, SceneParameterValueMap, SceneStatus } from '@vibestage/contracts';

interface ScenePosterRecord {
  readonly sceneId: string;
  readonly r2Key: string;
  readonly contentHash: string;
  readonly width: number;
  readonly height: number;
  readonly updatedAt: string;
}

export interface SceneRecord {
  readonly id: string;
  readonly ownerId: string;
  readonly presetId: string;
  readonly schemaVersion: number;
  readonly title: string;
  readonly parameters: SceneParameterValueMap;
  readonly cornerSignatureMode: CornerSignatureMode;
  readonly customSignatureHandle: string | null;
  readonly allowRemix: boolean;
  readonly status: SceneStatus;
  readonly remixCount: number;
  readonly poster: ScenePosterRecord | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreateSceneRecordInput {
  readonly id: string;
  readonly ownerId: string;
  readonly presetId: string;
  readonly schemaVersion: number;
  readonly title: string;
  readonly parameters: SceneParameterValueMap;
  readonly status: 'draft' | 'published';
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface UpsertScenePosterInput {
  readonly r2Key: string;
  readonly contentHash: string;
  readonly width: number;
  readonly height: number;
  readonly updatedAt: string;
}

export interface UpdateSceneRecordInput {
  readonly id: string;
  readonly ownerId: string;
  readonly schemaVersion: number;
  readonly title: string;
  readonly parameters: SceneParameterValueMap;
  readonly status: 'draft' | 'published';
  readonly updatedAt: string;
  readonly poster?: UpsertScenePosterInput;
}

// Cổng trừu tượng lưu trữ thực thể Scene và ScenePoster (04-sdd.md §2).
export interface SceneRepositoryPort {
  findSceneById(sceneId: string): Promise<SceneRecord | null>;
  createScene(input: CreateSceneRecordInput): Promise<SceneRecord>;
  updateSceneWithPoster(input: UpdateSceneRecordInput): Promise<SceneRecord>;
}
