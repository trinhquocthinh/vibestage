import type { SceneDto, SceneParameterValueMap, ScenePresetSummaryDto } from '@vibestage/contracts';
import type { StudioSessionIdentity } from '../../domain/studioState.js';

export class StudioApiError extends Error {
  readonly code: string;
  readonly status: number | undefined;

  constructor(code: string, message: string, status?: number) {
    super(message);
    this.name = 'StudioApiError';
    this.code = code;
    this.status = status;
  }
}

export interface CreateDraftSceneInput {
  readonly presetId: string;
  readonly title: string;
  readonly parameters: SceneParameterValueMap;
}

export interface PublishSceneWithPosterInput {
  readonly sceneId: string;
  readonly title: string;
  readonly parameters: SceneParameterValueMap;
  readonly posterBlob: Blob;
}

export interface StudioApiPort {
  listPresets(): Promise<readonly ScenePresetSummaryDto[]>;
  getSessionUser(): Promise<StudioSessionIdentity | null>;
  getSceneById(sceneId: string): Promise<SceneDto>;
  createDraftScene(input: CreateDraftSceneInput): Promise<SceneDto>;
  publishSceneWithPoster(input: PublishSceneWithPosterInput): Promise<SceneDto>;
  unpublishScene(sceneId: string): Promise<SceneDto>;
}
