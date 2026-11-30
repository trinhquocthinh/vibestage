import {
  CORNER_SIGNATURE_MODE,
  ERROR_CODE,
  SOCIAL_ASPECT_RATIO,
  SOCIAL_EXPORT_SCALE,
  validateCustomSignatureHandle,
  validateSceneParameters,
  type AuthorizeSocialExportBodyDto,
  type AuthorizeSocialExportResponseDto,
} from '@vibestage/contracts';
import type {
  ScenePresetRecord,
  ScenePresetRepositoryPort,
} from '@api/features/scenes/application/ports/scenePresetRepositoryPort.js';
import type { OptionalActor } from '@api/shared/auth/resolveOptionalActor.js';
import { AppError } from '@api/shared/errors/AppError.js';
import { hmacSha256Hex, signSignedToken } from '@api/shared/utils/crypto/hmacSign.js';
import {
  computeGuestQuotaKeyInput,
  formatSocialExportActorKey,
  formatUtcQuotaDate,
  normalizeClientIp,
} from '../domain/computeGuestQuotaKey.js';
import {
  evaluateSocialExportPolicy,
  type CustomHandleValidationSnapshot,
} from '../domain/evaluateSocialExportPolicy.js';
import {
  EXPORT_TOKEN_DOMAIN_TAG,
  EXPORT_TOKEN_TTL_MS,
  type SocialExportTokenPayload,
} from './exportTokenPayload.js';
import type { SocialExportQuotaRepositoryPort } from './ports/socialExportQuotaRepositoryPort.js';

export interface AuthorizeSocialExportInput {
  readonly actor: OptionalActor;
  readonly cfConnectingIp: string | undefined;
  readonly environment: string;
  readonly quotaSecret: string;
  readonly body: AuthorizeSocialExportBodyDto;
}

export interface AuthorizeSocialExportDeps {
  readonly presetRepository: ScenePresetRepositoryPort;
  readonly quotaRepository: SocialExportQuotaRepositoryPort;
  readonly now?: () => Date;
  readonly generateNonce?: () => string;
}

async function resolveActorKey(input: AuthorizeSocialExportInput, utcDate: string): Promise<string> {
  if (input.actor.kind === 'member') {
    return formatSocialExportActorKey({ kind: 'member', userId: input.actor.userId });
  }
  const ip = normalizeClientIp(input.cfConnectingIp, input.environment);
  const guestHmacHex = await hmacSha256Hex(input.quotaSecret, computeGuestQuotaKeyInput(ip, utcDate));
  return formatSocialExportActorKey({ kind: 'guest', guestHmacHex });
}

function validateOptionalBaseParameters(
  preset: ScenePresetRecord | null,
  baseParameters: Record<string, unknown> | undefined,
): void {
  if (!preset || !preset.licenseVerified || preset.status === 'draft' || baseParameters === undefined) {
    return;
  }
  const checked = validateSceneParameters(preset.parameterGroups, baseParameters);
  if (!checked.ok) {
    throw new AppError(
      ERROR_CODE.ERR_INVALID_SCENE_PARAMETER,
      422,
      'One or more scene parameters are out of valid bounds.',
    );
  }
}

function resolveCustomHandleSnapshot(
  actor: OptionalActor,
  body: AuthorizeSocialExportBodyDto,
): CustomHandleValidationSnapshot | undefined {
  if (actor.plan !== 'pro' || body.signature?.mode !== CORNER_SIGNATURE_MODE.CUSTOM_HANDLE) {
    return undefined;
  }
  const checked = validateCustomSignatureHandle(body.signature.customHandle ?? '');
  return checked.ok ? { ok: true, handle: checked.handle } : { ok: false, reason: checked.reason };
}

// Use case kiểm tra điều kiện xuất SocialExport và cấp exportToken ký HMAC TTL 5 phút (chưa trừ lượt).
export async function authorizeSocialExport(
  input: AuthorizeSocialExportInput,
  deps: AuthorizeSocialExportDeps,
): Promise<AuthorizeSocialExportResponseDto> {
  const now = deps.now ? deps.now() : new Date();
  const utcDate = formatUtcQuotaDate(now);
  const actorKey = await resolveActorKey(input, utcDate);

  const [preset, quotaPolicy, currentExportCount] = await Promise.all([
    deps.presetRepository.findPresetById(input.body.presetId),
    deps.quotaRepository.findQuotaPolicyByPlan(input.actor.plan),
    deps.quotaRepository.getDailyExportCount(actorKey, utcDate),
  ]);

  if (!quotaPolicy) {
    throw new AppError(ERROR_CODE.ERR_INTERNAL, 500, 'Quota policy configuration is missing.');
  }

  validateOptionalBaseParameters(preset, input.body.baseParameters);

  const decision = evaluateSocialExportPolicy({
    plan: input.actor.plan,
    preset,
    aspectRatio: input.body.aspectRatio ?? SOCIAL_ASPECT_RATIO.PORTRAIT,
    scale: input.body.scale ?? SOCIAL_EXPORT_SCALE.ONE_X,
    requestedSlideCount: input.body.slideCount,
    slidesLength: input.body.slides?.length,
    signatureMode: input.body.signature?.mode,
    customHandleValidation: resolveCustomHandleSnapshot(input.actor, input.body),
    quotaPolicy,
    currentExportCount,
  });

  const iat = now.getTime();
  const exp = iat + EXPORT_TOKEN_TTL_MS;
  const payload: SocialExportTokenPayload = {
    v: 1,
    actorKey,
    plan: input.actor.plan,
    utcDate,
    nonce: deps.generateNonce ? deps.generateNonce() : crypto.randomUUID(),
    iat,
    exp,
  };
  const exportToken = await signSignedToken(
    input.quotaSecret,
    EXPORT_TOKEN_DOMAIN_TAG,
    JSON.stringify(payload),
  );

  return {
    exportToken,
    expiresAt: new Date(exp).toISOString(),
    effectiveSignature: decision.effectiveSignature,
    resolutionPx: decision.resolutionPx,
    remainingDailyQuota: decision.remainingDailyQuota,
  };
}
