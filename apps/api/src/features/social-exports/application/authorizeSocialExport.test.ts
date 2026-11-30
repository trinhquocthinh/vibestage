import {
  CORNER_SIGNATURE_MODE,
  ERROR_CODE,
  SOCIAL_ASPECT_RATIO,
  SOCIAL_EXPORT_SCALE,
  type SubscriptionPlan,
} from '@vibestage/contracts';
import { describe, expect, it, vi } from 'vitest';
import type {
  ScenePresetRecord,
  ScenePresetRepositoryPort,
} from '@api/features/scenes/application/ports/scenePresetRepositoryPort.js';
import { AppError } from '@api/shared/errors/AppError.js';
import { verifySignedToken } from '@api/shared/utils/crypto/hmacSign.js';
import { authorizeSocialExport } from './authorizeSocialExport.js';
import { EXPORT_TOKEN_DOMAIN_TAG } from './exportTokenPayload.js';
import type {
  QuotaPolicyRecord,
  SocialExportQuotaRepositoryPort,
} from './ports/socialExportQuotaRepositoryPort.js';

const SECRET = 'unit-test-quota-secret-value-at-least-32-chars';

const FREE_PRESET: ScenePresetRecord = {
  id: 'preset_3d_tilt',
  slug: '3d-tilt-card',
  nameEn: '3D Tilt Card',
  nameVi: 'Thẻ nghiêng 3D',
  category: 'profile-card',
  tier: 'free',
  status: 'active',
  licenseVerified: true,
  licenseSource: 'MIT',
  schemaVersion: 1,
  parameterGroups: [
    {
      key: 'typography',
      label: 'Typography',
      parameters: [
        { type: 'string', key: 'headline', label: 'Headline', defaultValue: 'Hello', maxLength: 40 },
      ],
    },
    {
      key: 'palette',
      label: 'Palette',
      parameters: [{ type: 'color', key: 'accentColor', label: 'Accent', defaultValue: '#FF5500' }],
    },
  ],
  heroKeyframe: { cameraPosition: [0, 0, 5], cameraTarget: [0, 0, 0], fovDeg: 36 },
  thumbnailUrl: null,
  createdAt: '2026-11-29T00:00:00.000Z',
};

const PRO_PRESET: ScenePresetRecord = { ...FREE_PRESET, id: 'preset_cube_showcase', tier: 'pro' };

const POLICIES: Record<SubscriptionPlan, QuotaPolicyRecord> = {
  guest: { plan: 'guest', maxDailySocialExports: 3, maxCarouselSlides: 10, maxDailyExportsPerNetwork: 30 },
  free: { plan: 'free', maxDailySocialExports: 20, maxCarouselSlides: 10, maxDailyExportsPerNetwork: 30 },
  pro: { plan: 'pro', maxDailySocialExports: 500, maxCarouselSlides: 10, maxDailyExportsPerNetwork: 100 },
};

function createDeps(currentCount = 0, presets: readonly ScenePresetRecord[] = [FREE_PRESET, PRO_PRESET]) {
  const getDailyExportCount = vi.fn(async () => currentCount);
  const presetRepository: ScenePresetRepositoryPort = {
    listAllPresets: async () => presets,
    findPresetById: async (id) => presets.find((p) => p.id === id) ?? null,
  };
  const quotaRepository: SocialExportQuotaRepositoryPort = {
    findQuotaPolicyByPlan: async (plan) => POLICIES[plan] ?? null,
    getDailyExportCount,
    commitDailyExportAtomically: vi.fn(),
  };
  return { presetRepository, quotaRepository, getDailyExportCount };
}

describe('authorizeSocialExport use case (E2-S3-T1)', () => {
  it('TC-012: cấp exportToken HMAC TTL 5 phút cho guest với actorKey ẩn danh không chứa IP thô', async () => {
    const deps = createDeps(2);
    const fixedNow = new Date('2026-11-30T10:00:00.000Z');

    const result = await authorizeSocialExport(
      {
        actor: { kind: 'guest', plan: 'guest', userId: null },
        cfConnectingIp: '203.0.113.99',
        environment: 'production',
        quotaSecret: SECRET,
        body: {
          presetId: 'preset_3d_tilt',
          aspectRatio: SOCIAL_ASPECT_RATIO.PORTRAIT,
          scale: SOCIAL_EXPORT_SCALE.ONE_X,
          slides: [{ headline: 'Slide 1' }],
          signature: { mode: CORNER_SIGNATURE_MODE.NONE },
        },
      },
      { ...deps, now: () => fixedNow, generateNonce: () => 'nonce-1' },
    );

    expect(result.expiresAt).toBe('2026-11-30T10:05:00.000Z');
    expect(result.effectiveSignature).toEqual({ mode: 'platform_badge', customHandle: null });
    expect(result.resolutionPx).toEqual({ width: 1080, height: 1350 });
    expect(result.remainingDailyQuota).toBe(1);

    const verified = await verifySignedToken(SECRET, EXPORT_TOKEN_DOMAIN_TAG, result.exportToken);
    expect(verified).not.toBeNull();
    const payload = JSON.parse(verified!) as {
      actorKey: string;
      utcDate: string;
      plan: string;
      nonce: string;
    };
    expect(payload.actorKey.startsWith('g:')).toBe(true);
    expect(payload.actorKey).not.toContain('203.0.113.99');
    expect(payload.utcDate).toBe('2026-11-30');
    expect(payload.plan).toBe('guest');
    expect(payload.nonce).toBe('nonce-1');
  });

  it('TC-016: thành viên pro nhận chữ ký cá nhân hợp lệ và bị từ chối khi mạo danh VibeStage', async () => {
    const deps = createDeps(0);
    const proActor = { kind: 'member' as const, plan: 'pro' as const, userId: 'usr_pro_1' };

    const ok = await authorizeSocialExport(
      {
        actor: proActor,
        cfConnectingIp: undefined,
        environment: 'local',
        quotaSecret: SECRET,
        body: {
          presetId: 'preset_cube_showcase',
          aspectRatio: SOCIAL_ASPECT_RATIO.SQUARE,
          scale: SOCIAL_EXPORT_SCALE.TWO_X,
          slideCount: 1,
          signature: { mode: CORNER_SIGNATURE_MODE.CUSTOM_HANDLE, customHandle: '  @minh.design ' },
        },
      },
      deps,
    );
    expect(ok.effectiveSignature).toEqual({ mode: 'custom_handle', customHandle: '@minh.design' });
    expect(ok.resolutionPx).toEqual({ width: 2160, height: 2160 });

    await expect(
      authorizeSocialExport(
        {
          actor: proActor,
          cfConnectingIp: undefined,
          environment: 'local',
          quotaSecret: SECRET,
          body: {
            presetId: 'preset_cube_showcase',
            aspectRatio: SOCIAL_ASPECT_RATIO.SQUARE,
            scale: SOCIAL_EXPORT_SCALE.TWO_X,
            slideCount: 1,
            signature: { mode: CORNER_SIGNATURE_MODE.CUSTOM_HANDLE, customHandle: 'VibeStage Official' },
          },
        },
        deps,
      ),
    ).rejects.toMatchObject({ httpStatus: 422, code: ERROR_CODE.ERR_INVALID_SIGNATURE_HANDLE });
  });

  it('chặn 422 ERR_INVALID_SCENE_PARAMETER khi baseParameters vượt miền giá trị', async () => {
    const deps = createDeps(0);
    await expect(
      authorizeSocialExport(
        {
          actor: { kind: 'guest', plan: 'guest', userId: null },
          cfConnectingIp: '127.0.0.1',
          environment: 'local',
          quotaSecret: SECRET,
          body: {
            presetId: 'preset_3d_tilt',
            aspectRatio: SOCIAL_ASPECT_RATIO.SQUARE,
            scale: SOCIAL_EXPORT_SCALE.ONE_X,
            slideCount: 1,
            baseParameters: { accentColor: 'not-a-hex-color' },
          },
        },
        deps,
      ),
    ).rejects.toEqual(
      expect.objectContaining({ httpStatus: 422, code: ERROR_CODE.ERR_INVALID_SCENE_PARAMETER }),
    );
  });

  it('ném 500 ERR_INTERNAL khi bảng quota_policies thiếu cấu hình cho plan', async () => {
    const deps = createDeps(0);
    deps.quotaRepository.findQuotaPolicyByPlan = async () => null;
    await expect(
      authorizeSocialExport(
        {
          actor: { kind: 'guest', plan: 'guest', userId: null },
          cfConnectingIp: undefined,
          environment: 'local',
          quotaSecret: SECRET,
          body: { presetId: 'preset_3d_tilt', slideCount: 1 },
        },
        deps,
      ),
    ).rejects.toBeInstanceOf(AppError);
  });
});
