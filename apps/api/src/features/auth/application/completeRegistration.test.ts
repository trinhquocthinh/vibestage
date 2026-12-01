import { ERROR_CODE, OAUTH_PROVIDER } from '@vibestage/contracts';
import { describe, expect, it, vi } from 'vitest';
import type {
  ScenePresetRecord,
  ScenePresetRepositoryPort,
} from '@api/features/scenes/application/ports/scenePresetRepositoryPort.js';
import type {
  SceneRecord,
  SceneRepositoryPort,
} from '@api/features/scenes/application/ports/sceneRepositoryPort.js';
import { hashSessionToken } from '@api/shared/auth/hashSessionToken.js';
import { sha256Hex, signSignedToken } from '@api/shared/utils/crypto/hmacSign.js';
import { completeRegistration } from './completeRegistration.js';
import type { RegistrationRepositoryPort, SessionRepositoryPort } from './ports/authPorts.js';
import { PENDING_OAUTH_TOKEN_TAG } from './verifyPendingOAuthCookie.js';

const SECRET = 'test-session-secret-0123456789abcdef';
const NOW_MS = 1_764_500_000_000;
const VALID_PARAMS = { headline: 'Ship Fast', lightIntensity: 0.9, accentColor: '#FF5500', tiltDepth: 0.7 };

const numParam = (key: string, defaultValue: number) => ({
  key,
  label: key,
  type: 'number' as const,
  defaultValue,
  min: 0,
  max: 1,
  step: 0.05,
});

function makePreset(tier: 'free' | 'pro' = 'free'): ScenePresetRecord {
  const headline = {
    key: 'headline',
    label: 'Headline',
    type: 'string' as const,
    defaultValue: 'Hi',
    maxLength: 80,
  };
  const accent = { key: 'accentColor', label: 'Accent', type: 'color' as const, defaultValue: '#FF5500' };
  return {
    id: tier === 'pro' ? 'preset_cube_showcase' : 'preset_3d_tilt',
    slug: tier === 'pro' ? '3d-cube-showcase' : '3d-tilt-card',
    nameEn: tier === 'pro' ? 'Interactive 3D Cube Showcase' : '3D Glass Tilt Card',
    nameVi: 'Mau thu',
    category: 'profile-card',
    tier,
    status: 'active',
    licenseVerified: true,
    licenseSource: 'MIT',
    schemaVersion: 1,
    parameterGroups: [
      { key: 'copy', label: 'Copy', parameters: [headline, numParam('lightIntensity', 0.75)] },
      { key: 'palette', label: 'Palette', parameters: [accent] },
      { key: 'motion', label: 'Motion', parameters: [numParam('tiltDepth', 0.7)] },
    ],
    heroKeyframe: {
      cameraPosition: [0, 0, 5],
      cameraTarget: [0, 0, 0],
      fovDeg: 36,
      presetPose: { elapsedSec: 0, pitchRad: 0, yawRad: 0, rollRad: 0 },
    },
    thumbnailUrl: null,
    createdAt: '2026-11-30T00:00:00.000Z',
  };
}

async function makePendingCookie(overrides: Record<string, unknown> = {}): Promise<string> {
  const payload = {
    provider: OAUTH_PROVIDER.GITHUB,
    providerSubject: 'gh_100',
    email: 'minh@studio.example',
    displayName: 'Minh Studio',
    avatarUrl: null,
    redirectAfterLogin: '/studio/preset_3d_tilt',
    expiresAtMs: NOW_MS + 60_000,
    ...overrides,
  };
  return signSignedToken(SECRET, PENDING_OAUTH_TOKEN_TAG, JSON.stringify(payload));
}

function makeDeps(preset: ScenePresetRecord | null = makePreset('free')) {
  const sessionRepository: SessionRepositoryPort = {
    isIdentityBlocked: vi.fn().mockResolvedValue(false),
    findIdentityAccount: vi.fn().mockResolvedValue(null),
    findUserByVerifiedEmail: vi.fn().mockResolvedValue(null),
    linkOAuthIdentity: vi.fn().mockResolvedValue(undefined),
    createSession: vi.fn().mockResolvedValue(undefined),
    deleteActiveSessionByTokenHash: vi.fn().mockResolvedValue(true),
  };
  const sceneDefaults = {
    cornerSignatureMode: 'platform_badge',
    customSignatureHandle: null,
    allowRemix: true,
    remixCount: 0,
    poster: null,
  } as const;
  const registrationRepository: RegistrationRepositoryPort = {
    findFirstMeasurementRef: vi.fn().mockResolvedValue('remix'),
    findUserProfileById: vi.fn().mockResolvedValue(null),
    findSessionUserProfile: vi.fn().mockResolvedValue(null),
    createAccountWithSessionAtomically: vi.fn().mockImplementation(async (input) => ({
      user: { ...input.user, preferredLocale: 'en' as const, createdAt: input.user.nowIso },
      promotedScene: input.promotedScene
        ? ({ ...input.promotedScene, ...sceneDefaults } as SceneRecord)
        : null,
    })),
  };
  const presetRepository: ScenePresetRepositoryPort = {
    listAllPresets: vi.fn().mockResolvedValue([]),
    findPresetById: vi.fn().mockResolvedValue(preset),
  };
  const sceneRepository: SceneRepositoryPort = {
    findSceneById: vi.fn().mockResolvedValue(null),
    createScene: vi.fn(),
    updateSceneWithPoster: vi.fn(),
  };
  return {
    sessionRepository,
    registrationRepository,
    presetRepository,
    sceneRepository,
    now: () => NOW_MS,
    generateUserId: () => 'usr_new_1',
    generateSceneId: () => 'scn_new_1',
    generateRawSessionToken: () => 'cc'.repeat(32),
  };
}

const runReg = async (
  deps: ReturnType<typeof makeDeps>,
  body: Parameters<typeof completeRegistration>[0]['body'],
  measurementCookieHeader?: string,
) =>
  completeRegistration(
    { rawPendingCookie: await makePendingCookie(), measurementCookieHeader, body, sessionSecret: SECRET },
    deps,
  );

describe('completeRegistration (E3-S1-T2a, SPEC-003, TC-006..008, TC-063)', () => {
  it('TC-006 & TC-063: tạo tài khoản free, lưu transientDraft mẫu free và gán signup_source từ vs_mid', async () => {
    const deps = makeDeps(makePreset('free'));
    const result = await runReg(
      deps,
      {
        acceptedTerms: true,
        transientDraft: { presetId: 'preset_3d_tilt', title: 'My Launch Card', parameters: VALID_PARAMS },
      },
      'vs_mid=2026-11-30_0123456789abcdef01234567',
    );

    expect(result.rawSessionToken).toBe('cc'.repeat(32));
    expect(result.response.user.subscriptionPlan).toBe('free');
    expect(result.response.promotedScene?.status).toBe('draft');
    expect(result.response.promotedScene?.parameters).toEqual(VALID_PARAMS);
    expect(result.response.draftPromotionWarning).toBeUndefined();
    expect(deps.registrationRepository.createAccountWithSessionAtomically).toHaveBeenCalledWith(
      expect.objectContaining({
        user: expect.objectContaining({ signupSource: 'remix', subscriptionPlan: 'free' }),
        session: {
          tokenHash: await hashSessionToken('cc'.repeat(32)),
          expiresAtIso: new Date(NOW_MS + 30 * 24 * 60 * 60 * 1000).toISOString(),
        },
      }),
    );
  });

  it('TC-007: từ chối 422 ERR_TERMS_NOT_ACCEPTED khi acceptedTerms=false và không ghi D1', async () => {
    const deps = makeDeps();
    await expect(runReg(deps, { acceptedTerms: false })).rejects.toMatchObject({
      code: ERROR_CODE.ERR_TERMS_NOT_ACCEPTED,
      httpStatus: 422,
    });
    expect(deps.registrationRepository.createAccountWithSessionAtomically).not.toHaveBeenCalled();
  });

  it('TC-008: giữ tạo tài khoản free khi transientDraft dùng mẫu pro và trả cảnh báo ERR_PRO_PLAN_REQUIRED', async () => {
    const deps = makeDeps(makePreset('pro'));
    const result = await runReg(deps, {
      acceptedTerms: true,
      transientDraft: { presetId: 'preset_cube_showcase', parameters: VALID_PARAMS },
    });

    expect(result.response.user.subscriptionPlan).toBe('free');
    expect(result.response.promotedScene).toBeNull();
    expect(result.response.draftPromotionWarning).toBe(ERROR_CODE.ERR_PRO_PLAN_REQUIRED);
  });

  it('chặn danh tính thuộc blocked_identities (403) và tham số draft vượt biên (422) trước khi tạo tài khoản', async () => {
    const blockedDeps = makeDeps();
    blockedDeps.sessionRepository.isIdentityBlocked = vi.fn().mockResolvedValue(true);
    await expect(runReg(blockedDeps, { acceptedTerms: true })).rejects.toMatchObject({
      code: ERROR_CODE.ERR_ACCOUNT_SUSPENDED,
      httpStatus: 403,
    });
    expect(blockedDeps.sessionRepository.isIdentityBlocked).toHaveBeenCalledWith(
      'github',
      await sha256Hex('gh_100'),
    );

    const invalidParamDeps = makeDeps(makePreset('free'));
    await expect(
      runReg(invalidParamDeps, {
        acceptedTerms: true,
        transientDraft: { presetId: 'preset_3d_tilt', parameters: { lightIntensity: 99 } },
      }),
    ).rejects.toMatchObject({ code: ERROR_CODE.ERR_INVALID_SCENE_PARAMETER, httpStatus: 422 });
    expect(invalidParamDeps.registrationRepository.createAccountWithSessionAtomically).not.toHaveBeenCalled();
  });

  it('khôi phục an toàn khi bấm kép song song đụng UNIQUE và giữ không nhân đôi bản nháp', async () => {
    const deps = makeDeps(makePreset('free'));
    deps.registrationRepository.createAccountWithSessionAtomically = vi
      .fn()
      .mockRejectedValueOnce(new Error('SQLITE_CONSTRAINT: UNIQUE constraint failed: users.email'));
    deps.sessionRepository.findIdentityAccount = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ userId: 'usr_raced_1', accountStatus: 'active' });
    deps.registrationRepository.findUserProfileById = vi.fn().mockResolvedValue({
      id: 'usr_raced_1',
      email: 'minh@studio.example',
      displayName: 'Minh Studio',
      avatarUrl: null,
      subscriptionPlan: 'free',
      preferredLocale: 'en',
      createdAt: new Date(NOW_MS).toISOString(),
    });
    const out = await runReg(deps, {
      acceptedTerms: true,
      transientDraft: { presetId: 'preset_3d_tilt', parameters: VALID_PARAMS },
    });
    expect(out.response.user.id).toBe('usr_raced_1');
    expect(out.response.promotedScene).toBeNull();
    expect(deps.sessionRepository.createSession).toHaveBeenCalledOnce();
  });

  it('SPEC-020: từ chối ERR_SCHEMA_MIGRATION_MISSING nếu transientDraft.schemaVersion lệch mẫu mà thiếu hàm nâng cấp', async () => {
    const presetV2 = { ...makePreset('free'), schemaVersion: 2 };
    await expect(
      runReg(makeDeps(presetV2), {
        acceptedTerms: true,
        transientDraft: { presetId: 'preset_3d_tilt', schemaVersion: 1, parameters: VALID_PARAMS },
      }),
    ).rejects.toMatchObject({ code: ERROR_CODE.ERR_SCHEMA_MIGRATION_MISSING, httpStatus: 500 });
  });
});
