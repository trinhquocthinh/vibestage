import type {
  AuthSessionResponseDto,
  CompleteRegistrationBodyDto,
  CompleteRegistrationResponseDto,
  OAuthProvider,
  StartOAuthLoginResponseDto,
} from '@vibestage/contracts';
import type {
  StoredStudioAuthHandoff,
  StoredTransientSceneDraft,
} from '@web/shared/auth/browserDraftStorage.js';

export class AuthClientError extends Error {
  readonly code: string;
  readonly status: number | undefined;

  constructor(code: string, message: string, status?: number) {
    super(message);
    this.name = 'AuthClientError';
    this.code = code;
    this.status = status;
  }
}

export interface AuthApiPort {
  getSession(): Promise<AuthSessionResponseDto>;
  startOAuthLogin(provider: OAuthProvider, redirectAfterLogin: string): Promise<StartOAuthLoginResponseDto>;
  completeRegistration(body: CompleteRegistrationBodyDto): Promise<CompleteRegistrationResponseDto>;
  logout(): Promise<void>;
}

export interface DraftSessionStoragePort {
  readDraft(): StoredTransientSceneDraft | null;
  clearDraft(): void;
  writeHandoff(handoff: StoredStudioAuthHandoff): void;
}
