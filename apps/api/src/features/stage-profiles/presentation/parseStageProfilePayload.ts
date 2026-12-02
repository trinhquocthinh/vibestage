import { z } from '@hono/zod-openapi';
import {
  ERROR_CODE,
  MAX_SCENE_POSTER_BYTES,
  UpsertStageProfileRequestSchema,
  type UpsertStageProfileRequest,
} from '@vibestage/contracts';
import { AppError } from '@api/shared/errors/AppError.js';

const MAX_RAW_OG_POSTER_CEILING_BYTES = MAX_SCENE_POSTER_BYTES * 2;

export const UpsertStageProfileMultipartSchema = z.object({
  payload: z.string().min(1),
  ogPosterBlob: z.any().openapi({ type: 'string', format: 'binary' }).optional(),
});

export interface ParsedStageProfilePayload {
  readonly request: UpsertStageProfileRequest;
  readonly ogPosterBytes?: Uint8Array | undefined;
}

// Giải mã thân JSON cho PUT /api/v1/stage-profiles/me.
export function parseJsonStageProfilePayload(rawJson: unknown): ParsedStageProfilePayload {
  const checked = UpsertStageProfileRequestSchema.safeParse(rawJson);
  if (!checked.success) {
    throw new AppError(ERROR_CODE.ERR_BAD_REQUEST, 400, 'Malformed request payload.');
  }
  return { request: checked.data };
}

// Giải mã thân multipart/form-data chứa trường JSON payload và tệp ảnh ogPosterBlob tùy chọn.
export async function parseMultipartStageProfilePayload(
  rawForm: unknown,
  maxPosterBytes = MAX_RAW_OG_POSTER_CEILING_BYTES,
): Promise<ParsedStageProfilePayload> {
  const parsedForm = UpsertStageProfileMultipartSchema.safeParse(rawForm);
  if (!parsedForm.success) {
    throw new AppError(ERROR_CODE.ERR_BAD_REQUEST, 400, 'Malformed request payload.');
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(parsedForm.data.payload);
  } catch {
    throw new AppError(ERROR_CODE.ERR_BAD_REQUEST, 400, 'Malformed request payload.');
  }

  const checkedRequest = UpsertStageProfileRequestSchema.safeParse(parsedJson);
  if (!checkedRequest.success) {
    throw new AppError(ERROR_CODE.ERR_BAD_REQUEST, 400, 'Malformed request payload.');
  }

  let ogPosterBytes: Uint8Array | undefined;
  const blobField = parsedForm.data.ogPosterBlob;
  if (blobField !== undefined) {
    if (!(blobField instanceof Blob)) {
      throw new AppError(ERROR_CODE.ERR_BAD_REQUEST, 400, 'Malformed request payload.');
    }
    if (blobField.size > maxPosterBytes) {
      throw new AppError(
        ERROR_CODE.ERR_MEDIA_TOO_LARGE,
        413,
        'Uploaded image exceeds the maximum allowed size.',
      );
    }
    ogPosterBytes = new Uint8Array(await blobField.arrayBuffer());
  }

  return { request: checkedRequest.data, ogPosterBytes };
}
