import { z } from '@hono/zod-openapi';
import {
  ERROR_CODE,
  MAX_SCENE_POSTER_BYTES,
  SceneParameterValueMapSchema,
  UpdateSceneJsonBodySchema,
  UpdateSceneTargetStatusSchema,
  type UpdateSceneTargetStatus,
} from '@vibestage/contracts';
import { AppError } from '@api/shared/errors/AppError.js';

const MAX_RAW_POSTER_CEILING_BYTES = MAX_SCENE_POSTER_BYTES * 2;

export const UpdateSceneMultipartSchema = z.object({
  title: z.string().trim().min(1).max(100).optional(),
  parameters: z.string().optional(),
  targetStatus: UpdateSceneTargetStatusSchema.optional(),
  poster: z.any().openapi({ type: 'string', format: 'binary' }).optional(),
});

export interface ParsedPatchPayload {
  readonly title?: string | undefined;
  readonly parameters?: Record<string, unknown> | undefined;
  readonly targetStatus?: UpdateSceneTargetStatus | undefined;
  readonly posterBytes?: Uint8Array | undefined;
}

function decodeBase64Bytes(base64Input: string, maxPosterBytes: number): Uint8Array {
  const cleaned = base64Input.replace(/^data:[^;]+;base64,/, '').trim();
  const maxBase64Length = Math.ceil((maxPosterBytes * 4) / 3) + 4;
  if (cleaned.length > maxBase64Length) {
    throw new AppError(
      ERROR_CODE.ERR_MEDIA_TOO_LARGE,
      413,
      'Uploaded image exceeds the maximum allowed size.',
    );
  }
  try {
    const binary = atob(cleaned);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    throw new AppError(ERROR_CODE.ERR_BAD_REQUEST, 400, 'Malformed request payload.');
  }
}

// Giải mã payload multipart/form-data cho PATCH /api/v1/scenes/{sceneId} với trần thô chống tràn trước kiểm định QuotaPolicy.
export async function parseMultipartPatchPayload(
  rawForm: unknown,
  maxPosterBytes = MAX_RAW_POSTER_CEILING_BYTES,
): Promise<ParsedPatchPayload> {
  const parsedForm = UpdateSceneMultipartSchema.safeParse(rawForm);
  if (!parsedForm.success) {
    throw new AppError(ERROR_CODE.ERR_BAD_REQUEST, 400, 'Malformed request payload.');
  }
  const form = parsedForm.data;

  let parameters: Record<string, unknown> | undefined;
  if (form.parameters !== undefined && form.parameters.trim().length > 0) {
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(form.parameters);
    } catch {
      throw new AppError(ERROR_CODE.ERR_BAD_REQUEST, 400, 'Malformed request payload.');
    }
    const checked = SceneParameterValueMapSchema.safeParse(parsedJson);
    if (!checked.success) {
      throw new AppError(ERROR_CODE.ERR_BAD_REQUEST, 400, 'Malformed request payload.');
    }
    parameters = checked.data;
  }

  let posterBytes: Uint8Array | undefined;
  if (form.poster !== undefined) {
    if (form.poster instanceof Blob) {
      if (form.poster.size > maxPosterBytes) {
        throw new AppError(
          ERROR_CODE.ERR_MEDIA_TOO_LARGE,
          413,
          'Uploaded image exceeds the maximum allowed size.',
        );
      }
      posterBytes = new Uint8Array(await form.poster.arrayBuffer());
    } else if (typeof form.poster === 'string' && form.poster.length > 0) {
      posterBytes = decodeBase64Bytes(form.poster, maxPosterBytes);
    } else {
      throw new AppError(ERROR_CODE.ERR_BAD_REQUEST, 400, 'Malformed request payload.');
    }
  }

  return {
    title: form.title?.trim(),
    parameters,
    targetStatus: form.targetStatus,
    posterBytes,
  };
}

// Giải mã payload JSON cho PATCH /api/v1/scenes/{sceneId}.
export function parseJsonPatchPayload(
  rawJson: unknown,
  maxPosterBytes = MAX_RAW_POSTER_CEILING_BYTES,
): ParsedPatchPayload {
  const parsed = UpdateSceneJsonBodySchema.safeParse(rawJson);
  if (!parsed.success) {
    throw new AppError(ERROR_CODE.ERR_BAD_REQUEST, 400, 'Malformed request payload.');
  }
  return {
    title: parsed.data.title,
    parameters: parsed.data.parameters,
    targetStatus: parsed.data.targetStatus,
    posterBytes: parsed.data.posterBase64
      ? decodeBase64Bytes(parsed.data.posterBase64, maxPosterBytes)
      : undefined,
  };
}
