import type { OAuthProvider } from '@vibestage/contracts';

export interface VerifiedOAuthProfile {
  readonly provider: OAuthProvider;
  readonly providerSubject: string;
  readonly email: string;
  readonly displayName: string;
  readonly avatarUrl: string | null;
}

export interface OAuthProviderGatewayPort {
  generatePkcePair(): { readonly state: string; readonly codeVerifier: string };
  createAuthorizationUrl(input: {
    readonly provider: OAuthProvider;
    readonly state: string;
    readonly codeVerifier: string;
  }): string;
  exchangeCodeForProfile(input: {
    readonly provider: OAuthProvider;
    readonly code: string;
    readonly codeVerifier: string;
  }): Promise<VerifiedOAuthProfile>;
}

export interface AccountLookupRecord {
  readonly userId: string;
  readonly accountStatus: 'active' | 'suspended';
}

export interface SessionRepositoryPort {
  isIdentityBlocked(provider: OAuthProvider, providerSubjectHash: string): Promise<boolean>;
  findIdentityAccount(provider: OAuthProvider, providerSubject: string): Promise<AccountLookupRecord | null>;
  findUserByVerifiedEmail(email: string): Promise<AccountLookupRecord | null>;
  linkOAuthIdentity(input: {
    readonly userId: string;
    readonly provider: OAuthProvider;
    readonly providerSubject: string;
    readonly nowIso: string;
  }): Promise<void>;
  createSession(input: {
    readonly userId: string;
    readonly tokenHash: string;
    readonly expiresAtIso: string;
    readonly nowIso: string;
  }): Promise<void>;
  deleteActiveSessionByTokenHash(tokenHash: string, nowIso: string): Promise<boolean>;
}
