import {
  ERROR_CODE,
  type CompleteRegistrationBodyDto,
  type CompleteRegistrationResponseDto,
} from '@vibestage/contracts';
import type { ScenePresetRepositoryPort } from '@api/features/scenes/application/ports/scenePresetRepositoryPort.js';
import type { SceneRepositoryPort } from '@api/features/scenes/application/ports/sceneRepositoryPort.js';
import { toSceneDto } from '@api/features/scenes/application/saveAndPublishScene.js';
import {
  generateRandomHexToken,
  hashSessionToken,
  parseCookieValue,
} from '@api/shared/auth/hashSessionToken.js';
import { AppError } from '@api/shared/errors/AppError.js';
import { sha256Hex } from '@api/shared/utils/crypto/hmacSign.js';
import {
  evaluateRegistrationEligibility,
  normalizeSignupSource,
} from '../domain/completeRegistrationPolicy.js';
import { SESSION_TTL_MS } from '../domain/oauthCallbackPolicy.js';
import type { RegistrationRepositoryPort, SessionRepositoryPort } from './ports/authPorts.js';
import {
  buildPromotedSceneInput,
  validateTransientDraft,
  type ValidatedDraftPlan,
} from './promoteGuestDraft.js';
import { verifyPendingOAuthCookie, type VerifiedPendingOAuthPayload } from './verifyPendingOAuthCookie.js';

const MEASUREMENT_COOKIE_NAME = 'vs_mid';
const MEASUREMENT_ID_PATTERN = /^\d{4}-\d{2}-\d{2}_[0-9a-f]{24,64}$/u;

interface CompleteRegistrationInput {
  readonly rawPendingCookie: string | null;
  readonly measurementCookieHeader?: string | undefined;
  readonly body: CompleteRegistrationBodyDto;
  readonly sessionSecret: string;
}

interface CompleteRegistrationDeps {
  readonly sessionRepository: SessionRepositoryPort;
  readonly registrationRepository: RegistrationRepositoryPort;
  readonly presetRepository: ScenePresetRepositoryPort;
  readonly sceneRepository: SceneRepositoryPort;
  readonly now?: () => number;
  readonly generateUserId?: () => string;
  readonly generateSceneId?: () => string;
  readonly generateRawSessionToken?: () => string;
}

async function resolveInitialSignupSource(
  measurementCookieHeader: string | undefined,
  registrationRepo: RegistrationRepositoryPort,
): Promise<string | null> {
  const measurementId = parseCookieValue(measurementCookieHeader, MEASUREMENT_COOKIE_NAME);
  if (!measurementId || !MEASUREMENT_ID_PATTERN.test(measurementId)) {
    return null;
  }
  return normalizeSignupSource(await registrationRepo.findFirstMeasurementRef(measurementId));
}

interface RegistrationExecutionContext {
  readonly input: CompleteRegistrationInput;
  readonly pending: VerifiedPendingOAuthPayload;
  readonly validatedDraft: ValidatedDraftPlan | null;
  readonly rawSessionToken: string;
  readonly tokenHash: string;
  readonly nowMs: number;
  readonly deps: CompleteRegistrationDeps;
}

async function handleExistingUserSync(
  existingUserId: string,
  ctx: RegistrationExecutionContext,
): Promise<{ readonly rawSessionToken: string; readonly response: CompleteRegistrationResponseDto }> {
  const nowIso = new Date(ctx.nowMs).toISOString();
  const user = await ctx.deps.registrationRepository.findUserProfileById(existingUserId);
  if (!user) {
    throw new AppError(
      ERROR_CODE.ERR_UNAUTHORIZED,
      401,
      'Authentication is required to perform this action.',
    );
  }
  await ctx.deps.sessionRepository.linkOAuthIdentity({
    userId: user.id,
    provider: ctx.pending.provider,
    providerSubject: ctx.pending.providerSubject,
    nowIso,
  });
  await ctx.deps.sessionRepository.createSession({
    userId: user.id,
    tokenHash: ctx.tokenHash,
    expiresAtIso: new Date(ctx.nowMs + SESSION_TTL_MS).toISOString(),
    nowIso,
  });
  const promotion = buildPromotedSceneInput(
    ctx.validatedDraft,
    user.id,
    user.subscriptionPlan,
    nowIso,
    ctx.deps.generateSceneId,
  );
  const promotedScene = promotion.scene
    ? toSceneDto(await ctx.deps.sceneRepository.createScene(promotion.scene))
    : null;
  return {
    rawSessionToken: ctx.rawSessionToken,
    response: {
      user,
      promotedScene,
      ...(promotion.warning ? { draftPromotionWarning: promotion.warning } : {}),
    },
  };
}

async function lookupExistingAccount(
  sessionRepository: SessionRepositoryPort,
  provider: VerifiedPendingOAuthPayload['provider'],
  providerSubject: string,
  email: string,
) {
  return (
    (await sessionRepository.findIdentityAccount(provider, providerSubject)) ??
    (await sessionRepository.findUserByVerifiedEmail(email))
  );
}

async function createNewUserAndSession(
  ctx: RegistrationExecutionContext,
): Promise<{ readonly rawSessionToken: string; readonly response: CompleteRegistrationResponseDto }> {
  const nowIso = new Date(ctx.nowMs).toISOString();
  const userId = ctx.deps.generateUserId ? ctx.deps.generateUserId() : `usr_${crypto.randomUUID()}`;
  const signupSource = await resolveInitialSignupSource(
    ctx.input.measurementCookieHeader,
    ctx.deps.registrationRepository,
  );
  const promotion = buildPromotedSceneInput(
    ctx.validatedDraft,
    userId,
    'free',
    nowIso,
    ctx.deps.generateSceneId,
  );
  try {
    const persisted = await ctx.deps.registrationRepository.createAccountWithSessionAtomically({
      user: {
        id: userId,
        email: ctx.pending.email,
        displayName: ctx.pending.displayName,
        avatarUrl: ctx.pending.avatarUrl,
        subscriptionPlan: 'free',
        signupSource,
        acceptedTermsAt: nowIso,
        nowIso,
      },
      oauthIdentity: { provider: ctx.pending.provider, providerSubject: ctx.pending.providerSubject },
      session: { tokenHash: ctx.tokenHash, expiresAtIso: new Date(ctx.nowMs + SESSION_TTL_MS).toISOString() },
      promotedScene: promotion.scene,
    });
    return {
      rawSessionToken: ctx.rawSessionToken,
      response: {
        user: persisted.user,
        promotedScene: persisted.promotedScene ? toSceneDto(persisted.promotedScene) : null,
        ...(promotion.warning ? { draftPromotionWarning: promotion.warning } : {}),
      },
    };
  } catch (error) {
    const raced = await lookupExistingAccount(
      ctx.deps.sessionRepository,
      ctx.pending.provider,
      ctx.pending.providerSubject,
      ctx.pending.email,
    );
    if (raced?.accountStatus === 'suspended') {
      throw new AppError(
        ERROR_CODE.ERR_ACCOUNT_SUSPENDED,
        403,
        'This account has been suspended for policy violations.',
      );
    }
    if (raced?.accountStatus === 'active') {
      return handleExistingUserSync(raced.userId, { ...ctx, validatedDraft: null });
    }
    throw error;
  }
}

// Hoàn tất đăng ký lần đầu sau OAuth: kiểm điều khoản, chặn danh tính, gán signup_source và chuyển giao transientDraft (SPEC-003).
export async function completeRegistration(
  input: CompleteRegistrationInput,
  deps: CompleteRegistrationDeps,
): Promise<{ readonly rawSessionToken: string; readonly response: CompleteRegistrationResponseDto }> {
  const nowMs = deps.now ? deps.now() : Date.now();
  const pending = await verifyPendingOAuthCookie(input.rawPendingCookie, input.sessionSecret, nowMs);
  if (!pending) {
    throw new AppError(
      ERROR_CODE.ERR_UNAUTHORIZED,
      401,
      'Authentication is required to perform this action.',
    );
  }

  const subjectHash = await sha256Hex(pending.providerSubject.trim());
  const isBlocked = await deps.sessionRepository.isIdentityBlocked(pending.provider, subjectHash);
  const existing = await lookupExistingAccount(
    deps.sessionRepository,
    pending.provider,
    pending.providerSubject,
    pending.email,
  );

  const decision = evaluateRegistrationEligibility({
    acceptedTerms: input.body.acceptedTerms,
    isIdentityBlocked: isBlocked,
    existingAccountStatus: existing?.accountStatus ?? null,
  });
  if (decision === 'deny_suspended') {
    throw new AppError(
      ERROR_CODE.ERR_ACCOUNT_SUSPENDED,
      403,
      'This account has been suspended for policy violations.',
    );
  }
  if (decision === 'deny_terms') {
    throw new AppError(
      ERROR_CODE.ERR_TERMS_NOT_ACCEPTED,
      422,
      'Please accept the Terms of Service and Privacy Policy to continue.',
    );
  }

  const validatedDraft = await validateTransientDraft(input.body.transientDraft, deps.presetRepository);
  const rawSessionToken = deps.generateRawSessionToken
    ? deps.generateRawSessionToken()
    : generateRandomHexToken();
  const tokenHash = await hashSessionToken(rawSessionToken);
  const ctx: RegistrationExecutionContext = {
    input,
    pending,
    validatedDraft,
    rawSessionToken,
    tokenHash,
    nowMs,
    deps,
  };

  if (decision === 'allow_existing' && existing) {
    return handleExistingUserSync(existing.userId, ctx);
  }
  return createNewUserAndSession(ctx);
}
