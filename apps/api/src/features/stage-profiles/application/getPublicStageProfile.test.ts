import { ERROR_CODE, type ParameterGroups, type PresetParameterMigrationStep } from '@vibestage/contracts';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '@api/shared/errors/AppError.js';
import { getPublicStageProfile } from './getPublicStageProfile.js';
import type {
  PublicStageBlockRecord,
  PublicStageProfileRecord,
  PublicStageProfileRepositoryPort,
} from './ports/publicStageProfileRepositoryPort.js';

const BASE_GROUPS: ParameterGroups = [
  {
    key: 'copy',
    label: 'Copy',
    parameters: [
      { type: 'string', key: 'headline', label: 'Headline', defaultValue: 'Default', maxLength: 60 },
    ],
  },
];

function makeBlock(overrides: Partial<PublicStageBlockRecord> = {}): PublicStageBlockRecord {
  return {
    id: 'blk_1',
    sceneId: 'scn_1',
    title: '3D Glass Tilt Card',
    presetId: 'preset_3d_tilt',
    presetSlug: '3d-tilt-card',
    presetTier: 'free',
    presetSchemaVersion: 1,
    presetParameterGroups: BASE_GROUPS,
    sceneSchemaVersion: 1,
    parameters: { headline: 'Hello' },
    allowRemix: false,
    gridSpan: '2x1',
    orderIndex: 0,
    targetUrl: 'https://github.com/minh',
    posterR2Key: 'posters/scn_1/v1.webp',
    posterWidth: 1200,
    posterHeight: 675,
    ...overrides,
  };
}

function makeRecord(overrides: Partial<PublicStageProfileRecord> = {}): PublicStageProfileRecord {
  return {
    id: 'prf_1',
    handle: 'minh-design',
    displayName: 'Minh Tran',
    bio: 'Creative Engineer',
    hideFooterBadge: true,
    ogPosterR2Key: 'og-posters/prf_1/v1.webp',
    status: 'published',
    ownerPlan: 'free',
    ownerAccountStatus: 'active',
    blocks: [makeBlock()],
    ...overrides,
  };
}

function makeRepo(record: PublicStageProfileRecord | null): PublicStageProfileRepositoryPort {
  return {
    findPublicStageByHandle: vi.fn(async () => record),
    incrementViewCount: vi.fn(async () => undefined),
  };
}

async function expectNotAvailable(run: () => Promise<unknown>): Promise<void> {
  await expect(run()).rejects.toSatisfy(
    (err: unknown) =>
      err instanceof AppError && err.httpStatus === 404 && err.code === ERROR_CODE.ERR_STAGE_NOT_AVAILABLE,
  );
}

describe('getPublicStageProfile (SPEC-008, BR-029..032, BR-041, BR-052)', () => {
  it('ném 404 ERR_STAGE_NOT_AVAILABLE khi handle bẩn/NUL, không tồn tại, draft, suspended, chủ suspended hoặc hết block', async () => {
    const dirtyRepo = makeRepo(makeRecord());
    for (const bad of ['', 'ab', 'a'.repeat(31), 'bad\0handle', 'minh_design', '../etc']) {
      await expectNotAvailable(() => getPublicStageProfile(bad, dirtyRepo));
    }
    expect(dirtyRepo.findPublicStageByHandle).not.toHaveBeenCalled();

    await expectNotAvailable(() => getPublicStageProfile('minh-design', makeRepo(null)));
    await expectNotAvailable(() =>
      getPublicStageProfile('minh-design', makeRepo(makeRecord({ status: 'draft' }))),
    );
    await expectNotAvailable(() =>
      getPublicStageProfile('minh-design', makeRepo(makeRecord({ status: 'suspended' }))),
    );
    await expectNotAvailable(() =>
      getPublicStageProfile('minh-design', makeRepo(makeRecord({ ownerAccountStatus: 'suspended' }))),
    );
    await expectNotAvailable(() =>
      getPublicStageProfile('minh-design', makeRepo(makeRecord({ blocks: [] }))),
    );
  });

  it('áp đúng quy tắc gói Free vs Pro cho showFooterBadge (BR-031) & allowRemix (BR-032) và không lộ PII (BR-041)', async () => {
    const freeRepo = makeRepo(makeRecord({ ownerPlan: 'free', hideFooterBadge: true }));
    const freeView = await getPublicStageProfile('  MINH-DESIGN ', freeRepo);
    expect(freeRepo.findPublicStageByHandle).toHaveBeenCalledWith('minh-design');
    expect(freeView.showFooterBadge).toBe(true);
    expect(freeView.blocks[0]?.allowRemix).toBe(true);
    expect(freeView.ogPosterUrl).toBe('/media/og-posters/prf_1/v1.webp');
    expect(freeView.blocks[0]?.posterUrl).toBe('/media/posters/scn_1/v1.webp');
    expect('ownerId' in freeView).toBe(false);
    expect('email' in freeView).toBe(false);

    const proHidden = await getPublicStageProfile(
      'minh-design',
      makeRepo(
        makeRecord({ ownerPlan: 'pro', hideFooterBadge: true, blocks: [makeBlock({ allowRemix: false })] }),
      ),
    );
    expect(proHidden.showFooterBadge).toBe(false);
    expect(proHidden.blocks[0]?.allowRemix).toBe(false);

    const proVisible = await getPublicStageProfile(
      'minh-design',
      makeRepo(makeRecord({ ownerPlan: 'pro', hideFooterBadge: false, ogPosterR2Key: null })),
    );
    expect(proVisible.showFooterBadge).toBe(true);
    expect(proVisible.ogPosterUrl).toBeNull();
  });

  it('nâng schemaVersion tham số khối (BR-049), chỉ tăng view_count khi countView=true và nuốt lỗi tăng view an toàn', async () => {
    const customMigrations: Record<string, readonly PresetParameterMigrationStep[]> = {
      preset_3d_tilt: [
        {
          fromVersion: 1,
          toVersion: 2,
          migrate: (params) => ({ headline: String(params.headline ?? 'Fallback') + ' v2' }),
        },
      ],
    };
    const repo = makeRepo(
      makeRecord({
        blocks: [
          makeBlock({ sceneSchemaVersion: 1, presetSchemaVersion: 2, parameters: { headline: 'Hi' } }),
        ],
      }),
    );

    const noCount = await getPublicStageProfile('minh-design', repo, { countView: false, customMigrations });
    expect(noCount.blocks[0]?.schemaVersion).toBe(2);
    expect(noCount.blocks[0]?.parameters).toEqual({ headline: 'Hi v2' });
    expect(repo.incrementViewCount).not.toHaveBeenCalled();

    const failingViewRepo: PublicStageProfileRepositoryPort = {
      findPublicStageByHandle: vi.fn(async () => makeRecord()),
      incrementViewCount: vi.fn(async () => {
        throw new Error('D1 busy');
      }),
    };
    const withCount = await getPublicStageProfile('minh-design', failingViewRepo, { countView: true });
    expect(withCount.handle).toBe('minh-design');
    expect(failingViewRepo.incrementViewCount).toHaveBeenCalledWith('prf_1');
  });

  it('lọc bỏ khối mẫu pro cho chủ free (BR-015/017 -> 404 nếu rỗng) và vô hiệu hóa targetUrl độc hại chiều đọc (BR-045)', async () => {
    const proOnlyFreeRepo = makeRepo(
      makeRecord({ ownerPlan: 'free', blocks: [makeBlock({ presetTier: 'pro' })] }),
    );
    await expectNotAvailable(() =>
      getPublicStageProfile('minh-design', proOnlyFreeRepo, { countView: true }),
    );
    expect(proOnlyFreeRepo.incrementViewCount).not.toHaveBeenCalled();

    const mixedFreeRepo = makeRepo(
      makeRecord({
        ownerPlan: 'free',
        blocks: [
          makeBlock({ id: 'blk_pro', sceneId: 'scn_pro', presetTier: 'pro' }),
          makeBlock({
            id: 'blk_bad_url',
            sceneId: 'scn_ok',
            presetTier: 'free',
            targetUrl: 'javascript:alert(1)',
          }),
        ],
      }),
    );
    const mixed = await getPublicStageProfile('minh-design', mixedFreeRepo);
    expect(mixed.blocks.map((b) => b.id)).toEqual(['blk_bad_url']);
    expect(mixed.blocks[0]?.targetUrl).toBeNull();
  });
});
