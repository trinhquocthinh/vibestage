import { ERROR_CODE, validateSafeUrl, type PublicStageViewDto } from '@vibestage/contracts/public';
import {
  buildInitialsMonogram,
  isValidPublicHandleFormat,
  resolveSafeBlockLink as formatSafeBlockLink,
  resolveSafePosterUrl,
  type SafeBlockLink,
} from '../domain/publicStagePolicy.js';
import { PublicStageClientError, type PublicStageApiPort } from './ports/publicStagePort.js';

export { buildInitialsMonogram, resolveSafePosterUrl };

// Phòng thủ chiều hiển thị (BR-045): kiểm chặt qua validateSafeUrl (chặn domain độc hại, IP nội bộ, mailto chèn header) rồi mới định dạng nhãn.
export function resolveSafeBlockLink(rawUrl: string | null): SafeBlockLink | null {
  const checked = validateSafeUrl(rawUrl);
  if (!checked.ok || !checked.url) return null;
  return formatSafeBlockLink(checked.url);
}

export type PublicStageLoadState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly profile: PublicStageViewDto }
  | { readonly status: 'not_found'; readonly code: string }
  | { readonly status: 'error'; readonly message: string };

// Điều phối tải hồ sơ Stage công khai /stages/:handle (SPEC-008, TC-026).
export async function loadPublicStageProfile(
  rawHandle: string,
  port: PublicStageApiPort,
): Promise<PublicStageLoadState> {
  const trimmed = rawHandle.trim();
  if (!isValidPublicHandleFormat(trimmed)) {
    return { status: 'not_found', code: ERROR_CODE.ERR_STAGE_NOT_AVAILABLE };
  }

  try {
    const profile = await port.getPublicStage(trimmed.toLowerCase());
    return { status: 'ready', profile };
  } catch (error: unknown) {
    if (error instanceof PublicStageClientError) {
      if (error.status === 404 || error.code === ERROR_CODE.ERR_STAGE_NOT_AVAILABLE) {
        return { status: 'not_found', code: ERROR_CODE.ERR_STAGE_NOT_AVAILABLE };
      }
      return { status: 'error', message: `${error.code} — ${error.message}` };
    }
    return { status: 'error', message: 'Unable to load this stage right now. Please try again.' };
  }
}
