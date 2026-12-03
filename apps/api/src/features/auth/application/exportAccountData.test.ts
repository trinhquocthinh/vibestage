import { ERROR_CODE } from '@vibestage/contracts';
import { describe, expect, it, vi } from 'vitest';
import { exportAccountData } from './exportAccountData.js';
import type { AccountLifecycleRepositoryPort } from './ports/accountLifecyclePort.js';

const FIXED_NOW = new Date('2026-12-03T12:00:00.000Z');

function createMockRepo(): AccountLifecycleRepositoryPort {
  return {
    loadAccountExportSnapshot: vi.fn(async (userId) =>
      userId === 'usr_a'
        ? {
            account: {
              id: 'usr_a',
              email: 'alice@vibestage.test',
              displayName: 'Alice',
              avatarUrl: 'https://example.com/a.png',
              subscriptionPlan: 'free' as const,
              subscriptionExpiresAt: null,
              accountStatus: 'active' as const,
              signupSource: 'direct',
              preferredLocale: 'en' as const,
              termsAcceptedAt: '2026-12-01T00:00:00.000Z',
              createdAt: '2026-12-01T00:00:00.000Z',
              updatedAt: '2026-12-02T00:00:00.000Z',
            },
            oauthProviders: [{ provider: 'github', createdAt: '2026-12-01T00:00:00.000Z' }],
            stageProfile: {
              id: 'prf_a',
              handle: 'alice-stage',
              displayName: 'Alice Studio',
              bio: '3D cards',
              status: 'published',
              viewCount: 12,
              showFooterBadge: true,
              ogPosterR2Key: 'og/prf_a.png',
              createdAt: '2026-12-01T01:00:00.000Z',
              updatedAt: '2026-12-01T01:00:00.000Z',
              blocks: [],
            },
            scenes: [],
            mediaAssets: [],
            remixesCreated: [],
          }
        : null,
    ),
    listOwnedR2KeySources: vi.fn(async () => ({
      stageOgPosterR2Key: null,
      scenePosterR2Keys: [],
      mediaAssetR2Keys: [],
    })),
    hardDeleteAccountAtomically: vi.fn(async () => true),
  };
}

describe('exportAccountData (E5-S2-T1, SPEC-014, BR-043, TC-039)', () => {
  it('trả đúng bản xuất JSON kèm exportedAt của đúng chủ tài khoản và không chứa trường bí mật', async () => {
    const repo = createMockRepo();
    const exported = await exportAccountData(
      { userId: 'usr_a' },
      { accountLifecycleRepository: repo, now: () => FIXED_NOW },
    );

    expect(exported.exportedAt).toBe('2026-12-03T12:00:00.000Z');
    expect(exported.account.id).toBe('usr_a');
    expect(exported.oauthProviders).toEqual([{ provider: 'github', createdAt: '2026-12-01T00:00:00.000Z' }]);
    const rawJson = JSON.stringify(exported);
    expect(rawJson).not.toContain('tokenHash');
    expect(rawJson).not.toContain('providerSubject');
  });

  it('ném 401 ERR_UNAUTHORIZED nếu tài khoản không còn tồn tại trong D1', async () => {
    const repo = createMockRepo();
    await expect(
      exportAccountData({ userId: 'usr_ghost' }, { accountLifecycleRepository: repo, now: () => FIXED_NOW }),
    ).rejects.toMatchObject({ httpStatus: 401, code: ERROR_CODE.ERR_UNAUTHORIZED });
  });
});
