import { ERROR_CODE, OAUTH_PROVIDER, type SceneDto } from '@vibestage/contracts';
import { describe, expect, it, vi } from 'vitest';
import {
  loadLoginScreenState,
  loadTermsOnboardingState,
  startProviderOAuthFlow,
  submitTermsAcceptance,
  type TransientSceneDraftSnapshot,
} from './orchestrateAuthOnboarding.js';
import { AuthClientError, type AuthApiPort, type DraftSessionStoragePort } from './ports/authPorts.js';

const DRAFT: TransientSceneDraftSnapshot = {
  presetId: 'preset_3d_tilt',
  presetSlug: '3d-tilt-card',
  presetName: '3D Glass Tilt Card',
  presetTier: 'free',
  title: 'Minh Launch Draft',
  parameters: { headline: 'Minh Launch', accentColor: '#FF5500' },
  savedAtMs: 1_764_500_000_000,
};

const USER = {
  id: 'usr_1',
  email: 'minh@studio.example',
  displayName: 'Minh Studio',
  avatarUrl: null,
  subscriptionPlan: 'free' as const,
  preferredLocale: 'en' as const,
  createdAt: '2026-12-01T00:00:00.000Z',
};

const PROMOTED_SCENE: SceneDto = {
  id: 'scn_promoted_1',
  ownerId: 'usr_1',
  presetId: 'preset_3d_tilt',
  schemaVersion: 1,
  title: 'Minh Launch Draft',
  parameters: DRAFT.parameters,
  cornerSignatureMode: 'platform_badge',
  customSignatureHandle: null,
  allowRemix: true,
  status: 'draft',
  remixCount: 0,
  poster: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

function makeStorage(initialDraft: TransientSceneDraftSnapshot | null = DRAFT): DraftSessionStoragePort {
  let currentDraft = initialDraft;
  return {
    readDraft: vi.fn(() => currentDraft),
    clearDraft: vi.fn(() => {
      currentDraft = null;
    }),
    writeHandoff: vi.fn(),
  };
}

function makeApi(overrides: Partial<AuthApiPort> = {}): AuthApiPort {
  return {
    getSession: vi.fn(async () => ({
      authenticated: false,
      user: null,
      pendingRegistration: null,
    })),
    startOAuthLogin: vi.fn(async () => ({
      authorizeUrl: 'https://github.com/login/oauth/authorize?state=ok',
    })),
    completeRegistration: vi.fn(async () => ({ user: USER, promotedScene: PROMOTED_SCENE })),
    logout: vi.fn(async () => undefined),
    ...overrides,
  };
}

describe('orchestrateAuthOnboarding (E3-S1-T2b, TC-006..008)', () => {
  it('loadLoginScreenState điều hướng pending chưa lỗi sang /onboarding/terms và giữ draft khi error=oauth_cancelled', async () => {
    const pendingApi = makeApi({
      getSession: vi.fn(async () => ({
        authenticated: false,
        user: null,
        pendingRegistration: {
          provider: OAUTH_PROVIDER.GITHUB,
          email: 'minh@studio.example',
          displayName: 'Minh Studio',
          avatarUrl: null,
          redirectAfterLogin: '/studio/3d-tilt-card',
        },
      })),
    });
    const toTerms = await loadLoginScreenState(pendingApi, makeStorage(), '?next=%2Fstudio%2F3d-tilt-card');
    expect(toTerms).toEqual({
      kind: 'redirect',
      to: '/onboarding/terms?next=%2Fstudio%2F3d-tilt-card',
    });

    const storage = makeStorage();
    const cancelled = await loadLoginScreenState(
      makeApi(),
      storage,
      '?error=oauth_cancelled&next=%2Fstudio%2F3d-tilt-card',
    );
    expect(cancelled.kind).toBe('ready');
    if (cancelled.kind === 'ready') {
      expect(cancelled.draft).toEqual(DRAFT);
      expect(cancelled.errorBanner?.code).toBe('oauth_cancelled');
    }
    expect(storage.clearDraft).not.toHaveBeenCalled();
  });

  it('startProviderOAuthFlow trả URL PKCE hoặc lỗi banner mà không xóa bản nháp', async () => {
    const ok = await startProviderOAuthFlow(OAUTH_PROVIDER.GOOGLE, '/studio/3d-tilt-card', makeApi());
    expect(ok).toEqual({
      ok: true,
      authorizeUrl: 'https://github.com/login/oauth/authorize?state=ok',
    });

    const fail = await startProviderOAuthFlow(
      OAUTH_PROVIDER.GITHUB,
      '/studio/3d-tilt-card',
      makeApi({
        startOAuthLogin: vi.fn(async () => {
          throw new AuthClientError('ERR_BAD_REQUEST', 'Blocked origin', 403);
        }),
      }),
    );
    expect(fail.ok).toBe(false);
    if (!fail.ok) expect(fail.errorBanner.code).toBe('ERR_BAD_REQUEST');

    const unsafeUrl = await startProviderOAuthFlow(
      OAUTH_PROVIDER.GITHUB,
      '/studio/3d-tilt-card',
      makeApi({ startOAuthLogin: vi.fn(async () => ({ authorizeUrl: 'javascript:alert(1)' })) }),
    );
    expect(unsafeUrl).toEqual({
      ok: false,
      errorBanner: { code: 'ERR_BAD_REQUEST', message: 'Invalid OAuth authorization URL.' },
    });
  });

  it('submitTermsAcceptance giữ nguyên transientDraft khi 422 ERR_TERMS_NOT_ACCEPTED (TC-007) và chuyển giao khi hợp lệ (TC-006)', async () => {
    const storageFail = makeStorage();
    const termsRejected = await submitTermsAcceptance(
      false,
      '/studio/3d-tilt-card',
      makeApi({
        completeRegistration: vi.fn(async () => {
          throw new AuthClientError(
            ERROR_CODE.ERR_TERMS_NOT_ACCEPTED,
            'Please accept Terms and Privacy.',
            422,
          );
        }),
      }),
      storageFail,
    );
    expect(termsRejected.ok).toBe(false);
    expect(storageFail.clearDraft).not.toHaveBeenCalled();
    expect(storageFail.readDraft()).toEqual(DRAFT);

    const storageOk = makeStorage();
    const ok = await submitTermsAcceptance(true, '/studio/3d-tilt-card', makeApi(), storageOk);
    expect(ok).toEqual({
      ok: true,
      response: { user: USER, promotedScene: PROMOTED_SCENE },
      redirectPath: '/studio/3d-tilt-card',
    });
    expect(storageOk.clearDraft).toHaveBeenCalledTimes(1);
    expect(storageOk.writeHandoff).toHaveBeenCalledWith(
      expect.objectContaining({
        presetId: DRAFT.presetId,
        promotedScene: PROMOTED_SCENE,
        draftPromotionWarning: null,
      }),
    );
  });

  it('TC-008 & bảo vệ route: ghi handoff cảnh báo Pro khi free thử pro draft và điều hướng /login nếu thiếu pending', async () => {
    const proDraft: TransientSceneDraftSnapshot = {
      ...DRAFT,
      presetId: 'preset_cube_showcase',
      presetSlug: '3d-cube-showcase',
      presetTier: 'pro',
    };
    const storage = makeStorage(proDraft);
    const proRes = await submitTermsAcceptance(
      true,
      '/studio/3d-cube-showcase',
      makeApi({
        completeRegistration: vi.fn(async () => ({
          user: USER,
          promotedScene: null,
          draftPromotionWarning: ERROR_CODE.ERR_PRO_PLAN_REQUIRED,
        })),
      }),
      storage,
    );
    expect(proRes.ok).toBe(true);
    expect(storage.writeHandoff).toHaveBeenCalledWith(
      expect.objectContaining({
        presetId: 'preset_cube_showcase',
        promotedScene: null,
        draftPromotionWarning: ERROR_CODE.ERR_PRO_PLAN_REQUIRED,
      }),
    );

    const noPending = await loadTermsOnboardingState(
      makeApi(),
      makeStorage(),
      '?next=%2Fstudio%2F3d-tilt-card',
    );
    expect(noPending).toEqual({ kind: 'redirect', to: '/login?next=%2Fstudio%2F3d-tilt-card' });
  });
});
