import type { StageBuilderDraft } from './stageBuilderState.js';

export type StageBuilderBlockItem = StageBuilderDraft['blocks'][number];
export type StageBlockGridSpan = StageBuilderBlockItem['gridSpan'];

type AddSceneToBlocksResult =
  | { readonly ok: true; readonly blocks: readonly StageBuilderBlockItem[] }
  | { readonly ok: false; readonly reason: 'duplicate' | 'quota_exceeded' };

// Chuẩn hóa chỉ số thứ tự orderIndex liên tiếp 0..n-1 mà không đột biến mảng gốc.
export function normalizeBlockOrder(blocks: readonly StageBuilderBlockItem[]): StageBuilderBlockItem[] {
  return blocks.map((block, index) => ({ ...block, orderIndex: index }));
}

// Thêm cảnh mới vào cuối lưới (mặc định 1x1), chặn trùng sceneId và chặn vượt effectiveMax.
export function addSceneToBlocks(
  blocks: readonly StageBuilderBlockItem[],
  sceneId: string,
  effectiveMax: number,
): AddSceneToBlocksResult {
  if (blocks.some((block) => block.sceneId === sceneId)) {
    return { ok: false, reason: 'duplicate' };
  }
  const safeMax = Math.max(0, Math.trunc(effectiveMax));
  if (blocks.length >= safeMax) {
    return { ok: false, reason: 'quota_exceeded' };
  }
  const next: StageBuilderBlockItem[] = [
    ...blocks,
    { sceneId, gridSpan: '1x1', orderIndex: blocks.length, targetUrl: '' },
  ];
  return { ok: true, blocks: normalizeBlockOrder(next) };
}

// Xóa khối theo sceneId và chuẩn hóa lại orderIndex liên tiếp.
export function removeBlockAt(
  blocks: readonly StageBuilderBlockItem[],
  sceneId: string,
): StageBuilderBlockItem[] {
  return normalizeBlockOrder(blocks.filter((block) => block.sceneId !== sceneId));
}

// Di chuyển khối lên hoặc xuống 1 bậc an toàn; ở biên hoặc không tìm thấy thì giữ nguyên.
export function moveBlockByDirection(
  blocks: readonly StageBuilderBlockItem[],
  sceneId: string,
  direction: 'up' | 'down',
): StageBuilderBlockItem[] {
  const index = blocks.findIndex((block) => block.sceneId === sceneId);
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (index < 0 || targetIndex < 0 || targetIndex >= blocks.length) {
    return normalizeBlockOrder(blocks);
  }
  const reordered = [...blocks];
  const current = reordered[index];
  const neighbor = reordered[targetIndex];
  if (!current || !neighbor) {
    return normalizeBlockOrder(blocks);
  }
  reordered[index] = neighbor;
  reordered[targetIndex] = current;
  return normalizeBlockOrder(reordered);
}

// Cập nhật kích thước Bento gridSpan của khối theo sceneId.
export function updateBlockSpan(
  blocks: readonly StageBuilderBlockItem[],
  sceneId: string,
  gridSpan: StageBlockGridSpan,
): StageBuilderBlockItem[] {
  return blocks.map((block) => (block.sceneId === sceneId ? { ...block, gridSpan } : block));
}

// Cập nhật đường dẫn đích targetUrl của khối theo sceneId.
export function updateBlockTargetUrl(
  blocks: readonly StageBuilderBlockItem[],
  sceneId: string,
  targetUrl: string,
): StageBuilderBlockItem[] {
  return blocks.map((block) => (block.sceneId === sceneId ? { ...block, targetUrl } : block));
}
