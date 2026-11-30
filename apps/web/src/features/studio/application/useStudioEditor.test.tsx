import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { StudioApiPort } from './ports/studioApiPort.js';
import { useStudioEditor } from './useStudioEditor.js';

const MOCK_API_PORT: StudioApiPort = {
  listPresets: vi.fn(async () => []),
  ensureDevSession: vi.fn(async () => ({
    id: 'usr_dev_studio',
    email: 'studio@dev.vibestage.local',
    displayName: 'Dev studio',
    subscriptionPlan: 'free' as const,
  })),
  createDraftScene: vi.fn(async () => {
    throw new Error('not called');
  }),
  publishSceneWithPoster: vi.fn(async () => {
    throw new Error('not called');
  }),
};

function StudioEditorProbe() {
  const editor = useStudioEditor(MOCK_API_PORT);
  return (
    <output
      data-status={editor.state.status}
      data-title-cb={typeof editor.onTitleChange}
      data-param-cb={typeof editor.onParameterChange}
      data-publish-cb={typeof editor.onPublish}
      data-retry-cb={typeof editor.onRetry}
      data-select-preset-cb={typeof editor.onSelectPreset}
      data-attach-cb={typeof editor.attachSceneHandle}
    >
      {editor.state.status}
    </output>
  );
}

describe('useStudioEditor', () => {
  it('khởi tạo trạng thái loading và cung cấp đủ callbacks cho Studio', () => {
    const html = renderToStaticMarkup(<StudioEditorProbe />);
    expect(html).toContain('data-status="loading"');
    expect(html).toContain('data-title-cb="function"');
    expect(html).toContain('data-param-cb="function"');
    expect(html).toContain('data-publish-cb="function"');
    expect(html).toContain('data-retry-cb="function"');
    expect(html).toContain('data-select-preset-cb="function"');
    expect(html).toContain('data-attach-cb="function"');
  });
});
