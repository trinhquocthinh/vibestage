import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RemixButton } from './RemixButton.js';

describe('RemixButton (SPEC-009, BR-032, TC-028)', () => {
  it('render nút Remix kèm aria-label và data-testid khi allowRemix = true', () => {
    const html = renderToStaticMarkup(
      <RemixButton
        sceneId="scn_1"
        sceneTitle="3D Glass Tilt Card"
        allowRemix
        isPending={false}
        disabled={false}
        error={null}
        onClick={() => undefined}
      />,
    );
    expect(html).toContain('data-testid="public-stage-remix-scn_1"');
    expect(html).toContain('aria-label="Remix 3D Glass Tilt Card"');
    expect(html).toContain('>Remix<');
    expect(html).not.toContain('disabled=""');
  });

  it('ẩn hoàn toàn (trả rỗng) khi tác giả tắt allowRemix = false (BR-032, TC-028)', () => {
    const html = renderToStaticMarkup(
      <RemixButton
        sceneId="scn_locked"
        sceneTitle="Locked Scene"
        allowRemix={false}
        isPending={false}
        disabled={false}
        error={null}
        onClick={() => undefined}
      />,
    );
    expect(html).toBe('');
  });

  it('khóa nút với nhãn Remixing... khi đang gửi yêu cầu và hiện lỗi inline role="alert"', () => {
    const pendingHtml = renderToStaticMarkup(
      <RemixButton
        sceneId="scn_1"
        sceneTitle="3D Glass Tilt Card"
        allowRemix
        isPending
        disabled
        error={null}
        onClick={() => undefined}
      />,
    );
    expect(pendingHtml).toContain('disabled=""');
    expect(pendingHtml).toContain('aria-busy="true"');
    expect(pendingHtml).toContain('Remixing...');

    const errHtml = renderToStaticMarkup(
      <RemixButton
        sceneId="scn_1"
        sceneTitle="3D Glass Tilt Card"
        allowRemix
        isPending={false}
        disabled={false}
        error="ERR_REMIX_DISABLED — Creator disabled remix."
        onClick={() => undefined}
      />,
    );
    expect(errHtml).toContain('role="alert"');
    expect(errHtml).toContain('data-testid="public-stage-remix-error-scn_1"');
    expect(errHtml).toContain('ERR_REMIX_DISABLED');
  });
});
