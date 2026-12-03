import type {
  CompleteRegistrationResponseDto,
  OAuthProvider,
  PendingRegistrationSummaryDto,
} from '@vibestage/contracts';
import {
  isSafeOAuthAuthorizeUrl,
  resolveAuthErrorBanner,
  resolveGuestBackToStudioPath,
  resolvePostAuthStudioPath,
  type AuthErrorBanner,
  type ParsedTransientSceneDraft,
} from '../domain/authOnboardingPolicy.js';
import { AuthClientError, type AuthApiPort, type DraftSessionStoragePort } from './ports/authPorts.js';

export { resolveGuestBackToStudioPath };
export type TransientSceneDraftSnapshot = ParsedTransientSceneDraft;
export type { AuthErrorBanner };

export type LoginScreenViewState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'redirect'; readonly to: string }
  | {
      readonly kind: 'ready';
      readonly draft: TransientSceneDraftSnapshot | null;
      readonly redirectPath: string;
      readonly errorBanner: AuthErrorBanner | null;
      readonly connectingProvider: OAuthProvider | null;
    };

export type TermsOnboardingViewState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'redirect'; readonly to: string }
  | {
      readonly kind: 'ready';
      readonly pending: PendingRegistrationSummaryDto;
      readonly draft: TransientSceneDraftSnapshot | null;
      readonly redirectPath: string;
      readonly acceptedTerms: boolean;
      readonly isSubmitting: boolean;
      readonly errorBanner: AuthErrorBanner | null;
    };

type StartOAuthFlowResult =
  | { readonly ok: true; readonly authorizeUrl: string }
  | { readonly ok: false; readonly errorBanner: AuthErrorBanner };

type SubmitTermsResult =
  | { readonly ok: true; readonly response: CompleteRegistrationResponseDto; readonly redirectPath: string }
  | { readonly ok: false; readonly errorBanner: AuthErrorBanner };

function toAuthErrorBanner(error: unknown, fallbackCode: string): AuthErrorBanner {
  if (error instanceof AuthClientError) {
    return (
      resolveAuthErrorBanner(error.code, error.message) ?? {
        code: error.code,
        message: error.message,
      }
    );
  }
  return {
    code: fallbackCode,
    message: error instanceof Error ? error.message : 'Unable to reach authentication service.',
  };
}

// Khởi tạo trạng thái màn /login: tự chuyển sang /onboarding/terms nếu đã có pending OAuth và không bị lỗi (S7).
export async function loadLoginScreenState(
  apiPort: AuthApiPort,
  storage: DraftSessionStoragePort,
  rawSearch: string,
): Promise<LoginScreenViewState> {
  const params = new URLSearchParams(rawSearch);
  const draft = storage.readDraft();
  const redirectPath = resolvePostAuthStudioPath(params.get('next'), draft?.presetSlug);
  const errorBanner = resolveAuthErrorBanner(params.get('error'));

  try {
    const session = await apiPort.getSession();
    if (session.authenticated && session.user) {
      return { kind: 'redirect', to: redirectPath };
    }
    if (session.pendingRegistration && !errorBanner) {
      return { kind: 'redirect', to: `/onboarding/terms?next=${encodeURIComponent(redirectPath)}` };
    }
  } catch {
    // Mạng chập chờn vẫn giữ trang đăng nhập kèm bản nháp thay vì treo trắng màn hình.
  }

  return { kind: 'ready', draft, redirectPath, errorBanner, connectingProvider: null };
}

// Yêu cầu Worker tạo URL OAuth PKCE; khi lỗi tuyệt đối giữ nguyên transientDraft trong sessionStorage.
export async function startProviderOAuthFlow(
  provider: OAuthProvider,
  redirectAfterLogin: string,
  apiPort: AuthApiPort,
): Promise<StartOAuthFlowResult> {
  try {
    const res = await apiPort.startOAuthLogin(provider, redirectAfterLogin);
    if (!isSafeOAuthAuthorizeUrl(res.authorizeUrl)) {
      return {
        ok: false,
        errorBanner: { code: 'ERR_BAD_REQUEST', message: 'Invalid OAuth authorization URL.' },
      };
    }
    return { ok: true, authorizeUrl: res.authorizeUrl };
  } catch (error: unknown) {
    return { ok: false, errorBanner: toAuthErrorBanner(error, 'ERR_BAD_REQUEST') };
  }
}

// Tải trạng thái màn /onboarding/terms: yêu cầu phiên pendingRegistration hợp lệ, giữ bản nháp sẵn sàng chuyển giao.
export async function loadTermsOnboardingState(
  apiPort: AuthApiPort,
  storage: DraftSessionStoragePort,
  rawSearch: string,
): Promise<TermsOnboardingViewState> {
  const params = new URLSearchParams(rawSearch);
  const draft = storage.readDraft();

  try {
    const session = await apiPort.getSession();
    const redirectPath = resolvePostAuthStudioPath(
      params.get('next') ?? session.pendingRegistration?.redirectAfterLogin,
      draft?.presetSlug,
    );
    if (session.authenticated && session.user) {
      return { kind: 'redirect', to: redirectPath };
    }
    if (!session.pendingRegistration) {
      return { kind: 'redirect', to: `/login?next=${encodeURIComponent(redirectPath)}` };
    }
    return {
      kind: 'ready',
      pending: session.pendingRegistration,
      draft,
      redirectPath,
      acceptedTerms: false,
      isSubmitting: false,
      errorBanner: null,
    };
  } catch {
    const fallbackPath = resolvePostAuthStudioPath(params.get('next'), draft?.presetSlug);
    return { kind: 'redirect', to: `/login?next=${encodeURIComponent(fallbackPath)}` };
  }
}

// Hoàn tất đồng ý điều khoản và chuyển giao transientDraft (TC-006..TC-008); giữ nguyên nháp khi có lỗi.
export async function submitTermsAcceptance(
  acceptedTerms: boolean,
  redirectPath: string,
  apiPort: AuthApiPort,
  storage: DraftSessionStoragePort,
): Promise<SubmitTermsResult> {
  const draft = storage.readDraft();
  try {
    const response = await apiPort.completeRegistration({
      acceptedTerms,
      ...(draft
        ? {
            transientDraft: {
              presetId: draft.presetId,
              ...(draft.schemaVersion !== undefined ? { schemaVersion: draft.schemaVersion } : {}),
              ...(draft.title.trim().length > 0 ? { title: draft.title.trim() } : {}),
              parameters: draft.parameters,
            },
          }
        : {}),
    });

    storage.clearDraft();
    if (draft || response.promotedScene) {
      storage.writeHandoff({
        presetId: response.promotedScene?.presetId ?? draft?.presetId ?? '',
        presetSlug: draft?.presetSlug ?? response.promotedScene?.presetId ?? '',
        title: response.promotedScene?.title ?? draft?.title ?? '',
        parameters: (response.promotedScene?.parameters ?? draft?.parameters ?? {}) as Readonly<
          Record<string, string | number | boolean>
        >,
        promotedScene: response.promotedScene,
        draftPromotionWarning: response.draftPromotionWarning ?? null,
      });
    }
    return { ok: true, response, redirectPath };
  } catch (error: unknown) {
    return { ok: false, errorBanner: toAuthErrorBanner(error, 'ERR_INTERNAL') };
  }
}
