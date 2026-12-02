import {
  ERROR_CODE,
  ErrorEnvelopeSchema,
  PublicStageViewDtoSchema,
  type PublicStageViewDto,
} from '@vibestage/contracts';
import { PublicStageClientError, type PublicStageApiPort } from '../application/ports/publicStagePort.js';

async function parseJsonSafe(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

// Adapter HTTP ẩn danh (credentials: 'omit') gọi GET /api/v1/stage-profiles/public/:handle (SPEC-008, BR-041).
export function createHttpPublicStageAdapter(): PublicStageApiPort {
  return {
    async getPublicStage(normalizedHandle: string): Promise<PublicStageViewDto> {
      const response = await fetch(`/api/v1/stage-profiles/public/${encodeURIComponent(normalizedHandle)}`, {
        method: 'GET',
        credentials: 'omit',
      });
      const json = await parseJsonSafe(response);
      if (!response.ok) {
        const envelope = ErrorEnvelopeSchema.safeParse(json);
        if (envelope.success) {
          throw new PublicStageClientError(
            envelope.data.error.code,
            envelope.data.error.message,
            response.status,
          );
        }
        throw new PublicStageClientError(
          response.status === 404 ? ERROR_CODE.ERR_STAGE_NOT_AVAILABLE : ERROR_CODE.ERR_INTERNAL,
          'Unable to load stage profile.',
          response.status,
        );
      }

      const parsed = PublicStageViewDtoSchema.safeParse(json);
      if (!parsed.success) {
        throw new PublicStageClientError(
          ERROR_CODE.ERR_INTERNAL,
          'Unexpected response payload from public stage API.',
          500,
        );
      }
      return parsed.data;
    },
  };
}
