import { ERROR_CODE, validateSafeUrl } from '@vibestage/contracts';
import {
  addSceneToBlocks,
  moveBlockByDirection,
  normalizeBlockOrder,
  removeBlockAt,
  updateBlockSpan,
  updateBlockTargetUrl,
  type StageBlockGridSpan,
  type StageBuilderBlockItem,
} from '../domain/stageBuilderBlocks.js';
import type { StageBuilderPageState } from './orchestrateStageBuilder.js';

export type { StageBlockGridSpan, StageBuilderBlockItem };

export type StageBlockMutationAction =
  | { readonly kind: 'add'; readonly sceneId: string; readonly effectiveMax: number }
  | { readonly kind: 'remove'; readonly sceneId: string }
  | { readonly kind: 'move'; readonly sceneId: string; readonly direction: 'up' | 'down' }
  | { readonly kind: 'span'; readonly sceneId: string; readonly gridSpan: StageBlockGridSpan }
  | { readonly kind: 'url'; readonly sceneId: string; readonly targetUrl: string };

type AddSceneBlockOutcome =
  | { readonly ok: true; readonly blocks: readonly StageBuilderBlockItem[] }
  | { readonly ok: false; readonly reason: 'duplicate' | 'quota_exceeded'; readonly errorMessage: string };

// Kiểm tra nhanh đường dẫn targetUrl của từng khối ngay khi người dùng nhập (TC-020, TC-023, BR-045).
export function validateTargetUrlInline(rawUrl: string): string | null {
  const result = validateSafeUrl(rawUrl);
  if (result.ok) return null;
  return `${ERROR_CODE.ERR_UNSAFE_TARGET_URL} — ${result.reason}`;
}

// Điều phối thêm cảnh đã xuất bản vào danh sách khối nháp kèm thông báo mã lỗi hạn mức.
function addSceneBlockToDraft(
  blocks: readonly StageBuilderBlockItem[],
  sceneId: string,
  effectiveMax: number,
): AddSceneBlockOutcome {
  const result = addSceneToBlocks(blocks, sceneId, effectiveMax);
  if (result.ok) return result;
  const errorMessage =
    result.reason === 'quota_exceeded'
      ? `${ERROR_CODE.ERR_STAGE_BLOCK_QUOTA_EXCEEDED} — You have reached the maximum active blocks on your plan.`
      : 'This scene is already in your Stage grid.';
  return { ok: false, reason: result.reason, errorMessage };
}

function updateReadyBlocks(
  prev: Extract<StageBuilderPageState, { readonly kind: 'ready' }>,
  blocks: readonly StageBuilderBlockItem[],
  clearedSceneId?: string,
): StageBuilderPageState {
  const nextUrls = clearedSceneId
    ? Object.fromEntries(
        Object.entries(prev.errors.blockTargetUrls ?? {}).filter(([key]) => key !== clearedSceneId),
      )
    : prev.errors.blockTargetUrls;
  return {
    ...prev,
    draft: { ...prev.draft, blocks },
    errors: { ...prev.errors, blocks: undefined, blockTargetUrls: nextUrls },
    notice: null,
  };
}

// Áp dụng mọi thao tác thêm/xóa/sắp xếp/đổi span/đổi targetUrl lên trạng thái màn hình /builder.
export function applyStageBlockAction(
  prev: StageBuilderPageState,
  action: StageBlockMutationAction,
): StageBuilderPageState {
  if (prev.kind !== 'ready') return prev;
  const { blocks } = prev.draft;
  switch (action.kind) {
    case 'add': {
      const outcome = addSceneBlockToDraft(blocks, action.sceneId, action.effectiveMax);
      return outcome.ok
        ? updateReadyBlocks(prev, outcome.blocks)
        : { ...prev, errors: { ...prev.errors, blocks: outcome.errorMessage } };
    }
    case 'remove':
      return updateReadyBlocks(prev, removeBlockAt(blocks, action.sceneId), action.sceneId);
    case 'move':
      return updateReadyBlocks(prev, moveBlockByDirection(blocks, action.sceneId, action.direction));
    case 'span':
      return updateReadyBlocks(
        prev,
        normalizeBlockOrder(updateBlockSpan(blocks, action.sceneId, action.gridSpan)),
      );
    case 'url':
      return updateReadyBlocks(
        prev,
        updateBlockTargetUrl(blocks, action.sceneId, action.targetUrl),
        action.sceneId,
      );
  }
}
