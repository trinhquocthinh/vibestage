import { OAUTH_PROVIDER } from '@vibestage/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LoginPage } from './LoginPage.js';

describe('LoginPage (S7 /login)', () => {
  it('hiển thị huy hiệu giữ bản nháp, hai nút OAuth GitHub/Google và trạng thái Connecting + lỗi không có password field', () => {
    const html = renderToStaticMarkup(
      <LoginPage
        initialViewState={{
          kind: 'ready',
          draft: {
            presetId: 'preset_3d_tilt',
            presetSlug: '3d-tilt-card',
            presetName: '3D Glass Tilt Card',
            presetTier: 'free',
            title: 'Minh Tilt',
            parameters: { headline: 'Hello' },
            savedAtMs: 1_764_500_000_000,
          },
          redirectPath: '/studio/3d-tilt-card',
          errorBanner: { code: 'oauth_cancelled', message: 'Sign-in was cancelled.' },
          connectingProvider: OAUTH_PROVIDER.GOOGLE,
        }}
      />,
    );

    expect(html).toContain('login-draft-preserved-badge');
    expect(html).toContain('3D Glass Tilt Card');
    expect(html).toContain('Continue with GitHub');
    expect(html).toContain('Connecting...');
    expect(html).toContain('login-error-banner');
    expect(html).toContain('oauth_cancelled');
    expect(html).not.toContain('type="password"');
  });
});
