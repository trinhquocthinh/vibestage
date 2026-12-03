import { describe, expect, it } from 'vitest';
import type { StageBuilderPageState } from './orchestrateStageBuilder.js';
import { applyStageBlockAction, validateTargetUrlInline } from './stageBuilderBlockActions.js';

function makeReadyState(): StageBuilderPageState {
  return {
    kind: 'ready',
    user: {
      id: 'usr_a',
      email: 'minh@studio.example',
      displayName: 'Minh Nguyen',
      avatarUrl: null,
      subscriptionPlan: 'free',
      preferredLocale: 'en',
      createdAt: '2026-12-01T00:00:00.000Z',
    },
    profile: null,
    profileViews: 0,
    scenes: [],
    draft: { handle: 'minh-design', displayName: 'Minh', bio: '', hideFooterBadge: false, blocks: [] },
    errors: { blocks: 'old error', blockTargetUrls: { scn_1: 'ERR_UNSAFE_TARGET_URL' } },
    notice: 'Saved',
    isSubmitting: false,
  };
}

describe('stageBuilderBlockActions (TC-020, TC-023, BR-045)', () => {
  it('kiểm tra inline targetUrl: cho phép rỗng, https://, mailto: và chặn javascript:, data:, localhost', () => {
    expect(validateTargetUrlInline('')).toBeNull();
    expect(validateTargetUrlInline('   ')).toBeNull();
    expect(validateTargetUrlInline('https://github.com/minh')).toBeNull();
    expect(validateTargetUrlInline('mailto:minh@studio.example')).toBeNull();

    expect(validateTargetUrlInline('javascript:alert(1)')).toContain('ERR_UNSAFE_TARGET_URL');
    expect(validateTargetUrlInline('data:text/html,<script>alert(1)</script>')).toContain(
      'ERR_UNSAFE_TARGET_URL',
    );
    expect(validateTargetUrlInline('http://127.0.0.1:8787')).toContain('ERR_UNSAFE_TARGET_URL');
  });

  it('điều phối thêm, đổi kích thước, đổi thứ tự, gán URL, xóa khối và báo lỗi hạn mức/trùng', () => {
    // Giữ nguyên khi trang chưa ở trạng thái ready.
    expect(applyStageBlockAction({ kind: 'loading' }, { kind: 'remove', sceneId: 'scn_1' })).toEqual({
      kind: 'loading',
    });

    let st = makeReadyState();
    st = applyStageBlockAction(st, { kind: 'add', sceneId: 'scn_1', effectiveMax: 2 });
    st = applyStageBlockAction(st, { kind: 'add', sceneId: 'scn_2', effectiveMax: 2 });
    expect(st.kind === 'ready' && st.draft.blocks.map((b) => b.sceneId)).toEqual(['scn_1', 'scn_2']);

    const dup = applyStageBlockAction(st, { kind: 'add', sceneId: 'scn_1', effectiveMax: 2 });
    expect(dup.kind === 'ready' && dup.errors.blocks).toContain('already in your Stage grid');

    const over = applyStageBlockAction(st, { kind: 'add', sceneId: 'scn_3', effectiveMax: 2 });
    expect(over.kind === 'ready' && over.errors.blocks).toContain('ERR_STAGE_BLOCK_QUOTA_EXCEEDED');

    st = applyStageBlockAction(st, { kind: 'span', sceneId: 'scn_1', gridSpan: '2x1' });
    st = applyStageBlockAction(st, { kind: 'move', sceneId: 'scn_2', direction: 'up' });
    st = applyStageBlockAction(st, { kind: 'url', sceneId: 'scn_1', targetUrl: 'https://github.com/minh' });
    if (st.kind === 'ready') {
      expect(st.draft.blocks).toEqual([
        { sceneId: 'scn_2', gridSpan: '1x1', orderIndex: 0, targetUrl: '' },
        { sceneId: 'scn_1', gridSpan: '2x1', orderIndex: 1, targetUrl: 'https://github.com/minh' },
      ]);
      expect(st.errors.blockTargetUrls?.scn_1).toBeUndefined();
    }

    st = applyStageBlockAction(st, { kind: 'remove', sceneId: 'scn_2' });
    expect(st.kind === 'ready' && st.draft.blocks.map((b) => [b.sceneId, b.orderIndex])).toEqual([
      ['scn_1', 0],
    ]);
  });
});
