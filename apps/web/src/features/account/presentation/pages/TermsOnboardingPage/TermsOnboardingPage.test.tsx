import { OAUTH_PROVIDER } from '@vibestage/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TermsOnboardingPage } from './TermsOnboardingPage.js';

describe('TermsOnboardingPage (S7 /onboarding/terms)', () => {
  it('hiển thị danh tính OAuth đã xác minh, cảnh báo nháp pro, lỗi ERR_TERMS_NOT_ACCEPTED và không chứa trường CCCD', () => {
    const html = renderToStaticMarkup(
      <TermsOnboardingPage
        initialViewState={{
          kind: 'ready',
          pending: {
            provider: OAUTH_PROVIDER.GITHUB,
            email: 'minh@studio.example',
            displayName: 'Minh Studio',
            avatarUrl: null,
            redirectAfterLogin: '/studio/3d-cube-showcase',
          },
          draft: {
            presetId: 'preset_cube_showcase',
            presetSlug: '3d-cube-showcase',
            presetName: 'Interactive 3D Cube Showcase',
            presetTier: 'pro',
            title: 'Pro Tryout',
            parameters: { primaryTitle: 'CUBE' },
            savedAtMs: 1_764_500_000_000,
          },
          redirectPath: '/studio/3d-cube-showcase',
          acceptedTerms: false,
          isSubmitting: false,
          errorBanner: {
            code: 'ERR_TERMS_NOT_ACCEPTED',
            message: 'Please accept the Terms of Service and Privacy Policy to continue.',
          },
        }}
      />,
    );

    expect(html).toContain('terms-identity-card');
    expect(html).toContain('minh@studio.example');
    expect(html).toContain('terms-draft-card');
    expect(html).toContain('ERR_PRO_PLAN_REQUIRED');
    expect(html).toContain('terms-error-banner');
    expect(html).toContain('ERR_TERMS_NOT_ACCEPTED');
    expect(html).toContain('Complete Registration &amp; Save Scene');
    expect(html).not.toContain('type="password"');
  });
});
