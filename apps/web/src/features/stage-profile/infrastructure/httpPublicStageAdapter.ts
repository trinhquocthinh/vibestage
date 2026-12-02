import {
  ERROR_CODE,
  SCENE_PRESET_TIER,
  type PublicStageBlockDto,
  type PublicStageViewDto,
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

function parsePublicStageBlock(raw: unknown): PublicStageBlockDto | null {
  if (!isPlainRecord(raw)) return null;
  const id = asNonEmptyString(raw.id);
  const sceneId = asNonEmptyString(raw.sceneId);
  const title = asNonEmptyString(raw.title);
  const presetId = asNonEmptyString(raw.presetId);
  const presetSlug = asNonEmptyString(raw.presetSlug);
  const presetTier =
    raw.presetTier === SCENE_PRESET_TIER.FREE || raw.presetTier === SCENE_PRESET_TIER.PRO
      ? (raw.presetTier as ScenePresetTier)
      : null;
  const gridSpan =
    typeof raw.gridSpan === 'string' && VALID_GRID_SPANS.has(raw.gridSpan)
      ? (raw.gridSpan as StageGridSpan)
      : null;
  const schemaVersion = asPositiveIntOrNull(raw.schemaVersion);
  const orderIndex = asNonNegativeInt(raw.orderIndex);
  const targetUrl = asNullableString(raw.targetUrl);
  const posterUrl = asNullableString(raw.posterUrl);
  const posterWidth = asPositiveIntOrNull(raw.posterWidth);
  const posterHeight = asPositiveIntOrNull(raw.posterHeight);
  const parameters = parseParameterMap(raw.parameters);

  if (
    !id ||
    !sceneId ||
    !title ||
    !presetId ||
    !presetSlug ||
    !presetTier ||
    !gridSpan ||
    typeof schemaVersion !== 'number' ||
    orderIndex === null ||
    typeof raw.allowRemix !== 'boolean' ||
    targetUrl === undefined ||
    posterUrl === undefined ||
    posterWidth === undefined ||
    posterHeight === undefined ||
    !parameters
  ) {
    return null;
  }

  return {
    id,
    sceneId,
    title,
    presetId,
    presetSlug,
    presetTier,
    schemaVersion,
    parameters,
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

// Adapter HTTP ẩn danh (credentials: 'omit') gọi GET /api/v1/stage-profiles/public/:handle (SPEC-008, BR-041).
export function createHttpPublicStageAdapter(): PublicStageApiPort {
  return {
    async getPublicStage(normalizedHandle: string): Promise<PublicStageViewDto> {
      const prefetched = takePrefetchedPublicStage(normalizedHandle);
      const result = (prefetched ? await prefetched : null) ?? (await fetchPublicStageRaw(normalizedHandle));
      if (!result.ok) {
        const envelope = parseErrorEnvelope(result.payload);
        if (envelope) throw new PublicStageClientError(envelope.code, envelope.message, result.status);
        throw new PublicStageClientError(
          result.status === 404 ? ERROR_CODE.ERR_STAGE_NOT_AVAILABLE : ERROR_CODE.ERR_INTERNAL,
          'Unable to load stage profile.',
          result.status,
        );
      }
      return parsePublicStageResponse(result.payload);
    },
  };
}
