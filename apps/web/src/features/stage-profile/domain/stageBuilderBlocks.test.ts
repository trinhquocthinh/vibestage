import { describe, expect, it } from 'vitest';
import {
  addSceneToBlocks,
  moveBlockByDirection,
  normalizeBlockOrder,
  removeBlockAt,
  updateBlockSpan,
  updateBlockTargetUrl,
} from './stageBuilderBlocks.js';

describe('stageBuilderBlocks (BR-013, BR-014, SPEC-007)', () => {
  it('chuẩn hóa thứ tự orderIndex liên tiếp 0..n-1 và không đột biến mảng gốc', () => {
    const initial = [
      { sceneId: 'scn_a', gridSpan: '2x1' as const, orderIndex: 5, targetUrl: 'https://github.com/a' },
      { sceneId: 'scn_b', gridSpan: '1x1' as const, orderIndex: 12, targetUrl: '' },
    ];
    const normalized = normalizeBlockOrder(initial);
    expect(normalized.map((b) => b.orderIndex)).toEqual([0, 1]);
    expect(initial[0]?.orderIndex).toBe(5);
  });

  it('thêm cảnh mới mặc định 1x1, chặn sceneId trùng và chặn khi chạm trần effectiveMax', () => {
    const first = addSceneToBlocks([], 'scn_1', 2);
    expect(first).toEqual({
      ok: true,
      blocks: [{ sceneId: 'scn_1', gridSpan: '1x1', orderIndex: 0, targetUrl: '' }],
    });
    if (!first.ok) return;

    expect(addSceneToBlocks(first.blocks, 'scn_1', 2)).toEqual({ ok: false, reason: 'duplicate' });

    const second = addSceneToBlocks(first.blocks, 'scn_2', 2);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.blocks.map((b) => [b.sceneId, b.orderIndex])).toEqual([
      ['scn_1', 0],
      ['scn_2', 1],
    ]);

    expect(addSceneToBlocks(second.blocks, 'scn_3', 2)).toEqual({ ok: false, reason: 'quota_exceeded' });
  });

  it('xóa khối, đổi vị trí lên/xuống an toàn ở biên, và cập nhật gridSpan / targetUrl đúng khối', () => {
    const base = [
      { sceneId: 'scn_1', gridSpan: '1x1' as const, orderIndex: 0, targetUrl: '' },
      { sceneId: 'scn_2', gridSpan: '2x1' as const, orderIndex: 1, targetUrl: 'https://a.example' },
      { sceneId: 'scn_3', gridSpan: '2x2' as const, orderIndex: 2, targetUrl: '' },
    ];

    // Ở biên đầu/cuối hoặc sceneId không tồn tại thì giữ nguyên thứ tự.
    expect(moveBlockByDirection(base, 'scn_1', 'up').map((b) => b.sceneId)).toEqual([
      'scn_1',
      'scn_2',
      'scn_3',
    ]);
    expect(moveBlockByDirection(base, 'scn_3', 'down').map((b) => b.sceneId)).toEqual([
      'scn_1',
      'scn_2',
      'scn_3',
    ]);
    expect(moveBlockByDirection(base, 'scn_missing', 'up').map((b) => b.sceneId)).toEqual([
      'scn_1',
      'scn_2',
      'scn_3',
    ]);

    const movedUp = moveBlockByDirection(base, 'scn_2', 'up');
    expect(movedUp.map((b) => [b.sceneId, b.orderIndex])).toEqual([
      ['scn_2', 0],
      ['scn_1', 1],
      ['scn_3', 2],
    ]);

    const movedDown = moveBlockByDirection(movedUp, 'scn_1', 'down');
    expect(movedDown.map((b) => [b.sceneId, b.orderIndex])).toEqual([
      ['scn_2', 0],
      ['scn_3', 1],
      ['scn_1', 2],
    ]);

    const spanned = updateBlockSpan(movedDown, 'scn_1', '2x2');
    expect(spanned.find((b) => b.sceneId === 'scn_1')?.gridSpan).toBe('2x2');

    const linked = updateBlockTargetUrl(spanned, 'scn_3', 'mailto:hi@studio.example');
    expect(linked.find((b) => b.sceneId === 'scn_3')?.targetUrl).toBe('mailto:hi@studio.example');

    const removed = removeBlockAt(linked, 'scn_3');
    expect(removed.map((b) => [b.sceneId, b.orderIndex])).toEqual([
      ['scn_2', 0],
      ['scn_1', 1],
    ]);
  });
});
