import {
  ERROR_CODE,
  SCENE_PRESET_TIER,
  type PublicStageBlockDto,
  type PublicStageViewDto,
  type RemixPublicSceneResponse,
  type SceneParameterValue,
  type SceneParameterValueMap,
  type ScenePresetTier,
  type StageGridSpan,
} from '@vibestage/contracts/public';
import {
  takePrefetchedPublicStage,
  type PrefetchedPublicStageResult,
} from '@web/shared/http/publicStagePrefetch.js';
import { PublicStageClientError, type PublicStageApiPort } from '../application/ports/publicStagePort.js';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const VALID_GRID_SPANS: ReadonlySet<string> = new Set<StageGridSpan>(['1x1', '2x1', '2x2']);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function asNullableString(value: unknown): string | null | undefined {
  if (value === null) return null;
  return typeof value === 'string' ? value : undefined;
}

function asPositiveIntOrNull(value: unknown): number | null | undefined {
  if (value === null) return null;
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : undefined;
}

function asNonNegativeInt(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
}

function parseParameterMap(raw: unknown): SceneParameterValueMap | null {
  if (!isPlainRecord(raw)) return null;
  const out: Record<string, SceneParameterValue> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (FORBIDDEN_KEYS.has(key)) continue;
    const isValid =
      typeof val === 'string' ||
      typeof val === 'boolean' ||
      (typeof val === 'number' && Number.isFinite(val));
    if (!isValid) return null;
    Object.defineProperty(out, key, { value: val, enumerable: true, writable: true, configurable: true });
  }
  return out;
}

function parsePresetTier(raw: unknown): ScenePresetTier | null {
  return raw === SCENE_PRESET_TIER.FREE || raw === SCENE_PRESET_TIER.PRO ? raw : null;
}

function parseSharedSceneFields(raw: Record<string, unknown>) {
  const presetId = asNonEmptyString(raw.presetId);
  const presetSlug = asNonEmptyString(raw.presetSlug);
  const presetTier = parsePresetTier(raw.presetTier);
  const schemaVersion = asPositiveIntOrNull(raw.schemaVersion);
  const title = asNonEmptyString(raw.title);
  const parameters = parseParameterMap(raw.parameters);
  if (!presetId || !presetSlug || !presetTier || typeof schemaVersion !== 'number' || !title || !parameters) {
    return null;
  }
  return { presetId, presetSlug, presetTier, schemaVersion, title, parameters };
}

function parsePublicStageBlock(raw: unknown): PublicStageBlockDto | null {
  if (!isPlainRecord(raw)) return null;
  const base = parseSharedSceneFields(raw);
  const id = asNonEmptyString(raw.id);
  const sceneId = asNonEmptyString(raw.sceneId);
  const gridSpan =
    typeof raw.gridSpan === 'string' && VALID_GRID_SPANS.has(raw.gridSpan)
      ? (raw.gridSpan as StageGridSpan)
      : null;
  const orderIndex = asNonNegativeInt(raw.orderIndex);
  const targetUrl = asNullableString(raw.targetUrl);
  const posterUrl = asNullableString(raw.posterUrl);
  const posterWidth = asPositiveIntOrNull(raw.posterWidth);
  const posterHeight = asPositiveIntOrNull(raw.posterHeight);
  if (
    !base ||
    !id ||
    !sceneId ||
    !gridSpan ||
    orderIndex === null ||
    typeof raw.allowRemix !== 'boolean' ||
    targetUrl === undefined ||
    posterUrl === undefined ||
    posterWidth === undefined ||
    posterHeight === undefined
  ) {
    return null;
  }
  return {
    ...base,
    id,
    sceneId,
    allowRemix: raw.allowRemix,
    gridSpan,
    orderIndex,
    targetUrl,
    posterUrl,
    posterWidth,
    posterHeight,
  };
}

function parseErrorEnvelope(raw: unknown): { readonly code: string; readonly message: string } | null {
  if (!isPlainRecord(raw) || !isPlainRecord(raw.error)) return null;
  const code = asNonEmptyString(raw.error.code);
  const message = asNonEmptyString(raw.error.message);
  return code && message ? { code, message } : null;
}

// Bộ phân tích cấu trúc 0-Zod cho phản hồi GET /api/v1/stage-profiles/public/:handle (SPEC-008, NFR-1, TC-054).
function parsePublicStageResponse(raw: unknown): PublicStageViewDto {
  const invalid = () =>
    new PublicStageClientError(
      ERROR_CODE.ERR_INTERNAL,
      'Unexpected response payload from public stage API.',
      500,
    );
  if (!isPlainRecord(raw) || !Array.isArray(raw.blocks)) throw invalid();

  const handle = asNonEmptyString(raw.handle);
  const displayName = asNonEmptyString(raw.displayName);
  const bio = asNullableString(raw.bio);
  const ogPosterUrl = asNullableString(raw.ogPosterUrl);
  if (
    !handle ||
    !displayName ||
    bio === undefined ||
    ogPosterUrl === undefined ||
    typeof raw.showFooterBadge !== 'boolean'
  ) {
    throw invalid();
  }

  const blocks: PublicStageBlockDto[] = [];
  for (const item of raw.blocks) {
    const parsedBlock = parsePublicStageBlock(item);
    if (!parsedBlock) throw invalid();
    blocks.push(parsedBlock);
  }

  return { handle, displayName, bio, showFooterBadge: raw.showFooterBadge, ogPosterUrl, blocks };
}

async function parseJsonSafe(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

async function fetchPublicStageRaw(normalizedHandle: string): Promise<PrefetchedPublicStageResult> {
  const response = await fetch(`/api/v1/stage-profiles/public/${encodeURIComponent(normalizedHandle)}`, {
    method: 'GET',
    credentials: 'omit',
  });
  return { ok: response.ok, status: response.status, payload: await parseJsonSafe(response) };
}

function parseRemixPublicSceneResponse(raw: unknown): RemixPublicSceneResponse {
  const invalid = () =>
    new PublicStageClientError(ERROR_CODE.ERR_INTERNAL, 'Unexpected response payload from remix API.', 500);
  if (
    !isPlainRecord(raw) ||
    typeof raw.requiresProToSave !== 'boolean' ||
    !isPlainRecord(raw.remixedSceneDraft)
  ) {
    throw invalid();
  }
  const d = raw.remixedSceneDraft;
  const id = d.id === null ? null : asNonEmptyString(d.id);
  const base = parseSharedSceneFields(d);
  const invalidIdInvariant = raw.requiresProToSave ? id !== null : id === null;
  if ((d.id !== null && !id) || invalidIdInvariant || !base || d.status !== 'draft') {
    throw invalid();
  }
  return {
    requiresProToSave: raw.requiresProToSave,
    remixedSceneDraft: { ...base, id, status: 'draft' },
  };
}

function throwApiError(payload: unknown, status: number, fallbackCode: string, fallbackMsg: string): never {
  const envelope = parseErrorEnvelope(payload);
  if (envelope) throw new PublicStageClientError(envelope.code, envelope.message, status);
  throw new PublicStageClientError(fallbackCode, fallbackMsg, status);
}

// Adapter HTTP 0-Zod cho trang công khai: GET ẩn danh (credentials: 'omit') và POST remix có phiên (credentials: 'include').
export function createHttpPublicStageAdapter(): PublicStageApiPort {
  return {
    async getPublicStage(normalizedHandle: string): Promise<PublicStageViewDto> {
      const prefetched = takePrefetchedPublicStage(normalizedHandle);
      const result = (prefetched ? await prefetched : null) ?? (await fetchPublicStageRaw(normalizedHandle));
      if (!result.ok) {
        throwApiError(
          result.payload,
          result.status,
          result.status === 404 ? ERROR_CODE.ERR_STAGE_NOT_AVAILABLE : ERROR_CODE.ERR_INTERNAL,
          'Unable to load stage profile.',
        );
      }
      return parsePublicStageResponse(result.payload);
    },

    async remixPublicScene(sceneId: string): Promise<RemixPublicSceneResponse> {
      const response = await fetch(`/api/v1/scenes/${encodeURIComponent(sceneId)}/remix`, {
        method: 'POST',
        credentials: 'include',
      });
      const payload = await parseJsonSafe(response);
      if (!response.ok) {
        throwApiError(
          payload,
          response.status,
          response.status === 401 ? ERROR_CODE.ERR_UNAUTHORIZED : ERROR_CODE.ERR_INTERNAL,
          'Unable to remix this scene right now.',
        );
      }
      return parseRemixPublicSceneResponse(payload);
    },
  };
}
