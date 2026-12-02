import {
  ParameterGroupsSchema,
  SCENE_PRESET_STATUS,
  SCENE_STATUS,
  SceneParameterValueMapSchema,
  ScenePresetTierSchema,
  STAGE_BLOCK_STATUS,
  STAGE_PROFILE_STATUS,
  StageGridSpanSchema,
  StageProfileStatusSchema,
  SUBSCRIPTION_PLAN,
  type SubscriptionPlan,
} from '@vibestage/contracts';
import { and, asc, eq, ne, sql } from 'drizzle-orm';
import { createDbClient } from '@api/shared/db/createDbClient.js';
import { scenePosters, scenePresets, scenes } from '@api/shared/db/schema/scenes.js';
import { stageBlocks, stageProfiles } from '@api/shared/db/schema/stages.js';
import { users } from '@api/shared/db/schema/users.js';
import type {
  PublicStageBlockRecord,
  PublicStageProfileRecord,
  PublicStageProfileRepositoryPort,
} from '../application/ports/publicStageProfileRepositoryPort.js';

type ApiDb = ReturnType<typeof createDbClient>;

function parseSubscriptionPlan(raw: string): SubscriptionPlan {
  return raw === SUBSCRIPTION_PLAN.PRO ? SUBSCRIPTION_PLAN.PRO : SUBSCRIPTION_PLAN.FREE;
}

function parseAccountStatus(raw: string): 'active' | 'suspended' {
  return raw === 'active' ? 'active' : 'suspended';
}

function parseJsonSafe(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

async function queryPublishedBlocks(db: ApiDb, profileId: string): Promise<PublicStageBlockRecord[]> {
  const blockRows = await db
    .select({
      id: stageBlocks.id,
      sceneId: stageBlocks.sceneId,
      gridSpan: stageBlocks.gridSpan,
      orderIndex: stageBlocks.orderIndex,
      targetUrl: stageBlocks.targetUrl,
      title: scenes.title,
      presetId: scenes.presetId,
      sceneSchemaVersion: scenes.schemaVersion,
      parametersJson: scenes.parametersJson,
      allowRemix: scenes.allowRemix,
      presetSlug: scenePresets.slug,
      presetTier: scenePresets.tier,
      presetSchemaVersion: scenePresets.schemaVersion,
      parameterSchemaJson: scenePresets.parameterSchemaJson,
      posterR2Key: scenePosters.r2Key,
      posterWidth: scenePosters.width,
      posterHeight: scenePosters.height,
    })
    .from(stageBlocks)
    .innerJoin(scenes, eq(stageBlocks.sceneId, scenes.id))
    .innerJoin(scenePresets, eq(scenes.presetId, scenePresets.id))
    .leftJoin(scenePosters, eq(scenePosters.sceneId, scenes.id))
    .where(
      and(
        eq(stageBlocks.profileId, profileId),
        eq(stageBlocks.status, STAGE_BLOCK_STATUS.PUBLISHED),
        eq(scenes.status, SCENE_STATUS.PUBLISHED),
        eq(scenePresets.licenseVerified, 1),
        ne(scenePresets.status, SCENE_PRESET_STATUS.DRAFT),
      ),
    )
    .orderBy(asc(stageBlocks.orderIndex), asc(stageBlocks.id));

  return blockRows.map((b) => ({
    id: b.id,
    sceneId: b.sceneId,
    title: b.title,
    presetId: b.presetId,
    presetSlug: b.presetSlug,
    presetTier: ScenePresetTierSchema.parse(b.presetTier),
    presetSchemaVersion: b.presetSchemaVersion,
    presetParameterGroups: ParameterGroupsSchema.parse(parseJsonSafe(b.parameterSchemaJson)),
    sceneSchemaVersion: b.sceneSchemaVersion,
    parameters: SceneParameterValueMapSchema.parse(parseJsonSafe(b.parametersJson)),
    allowRemix: b.allowRemix === 1,
    gridSpan: StageGridSpanSchema.parse(b.gridSpan),
    orderIndex: b.orderIndex,
    targetUrl: b.targetUrl,
    posterR2Key: b.posterR2Key ?? null,
    posterWidth: b.posterWidth ?? null,
    posterHeight: b.posterHeight ?? null,
  }));
}

// Adapter Drizzle D1 phục vụ truy vấn công khai StageProfile & đếm lượt xem ẩn danh không lưu IP (SPEC-008, SPEC-015).
export function createDrizzlePublicStageProfileRepository(
  dbBinding: D1Database,
): PublicStageProfileRepositoryPort {
  const db = createDbClient(dbBinding);

  return {
    async findPublicStageByHandle(normalizedHandle: string): Promise<PublicStageProfileRecord | null> {
      const [row] = await db
        .select({
          id: stageProfiles.id,
          handle: stageProfiles.handle,
          displayName: stageProfiles.displayName,
          bio: stageProfiles.bio,
          hideFooterBadge: stageProfiles.hideFooterBadge,
          ogPosterR2Key: stageProfiles.ogPosterR2Key,
          status: stageProfiles.status,
          ownerPlan: users.subscriptionPlan,
          ownerAccountStatus: users.accountStatus,
        })
        .from(stageProfiles)
        .innerJoin(users, eq(stageProfiles.ownerId, users.id))
        .where(sql`lower(${stageProfiles.handle}) = ${normalizedHandle}`)
        .limit(1);

      if (!row) return null;
      const blocks = await queryPublishedBlocks(db, row.id);
      return {
        id: row.id,
        handle: row.handle,
        displayName: row.displayName,
        bio: row.bio,
        hideFooterBadge: row.hideFooterBadge === 1,
        ogPosterR2Key: row.ogPosterR2Key,
        status: StageProfileStatusSchema.parse(row.status),
        ownerPlan: parseSubscriptionPlan(row.ownerPlan),
        ownerAccountStatus: parseAccountStatus(row.ownerAccountStatus),
        blocks,
      };
    },

    async incrementViewCount(profileId: string): Promise<void> {
      await db
        .update(stageProfiles)
        .set({ viewCount: sql`${stageProfiles.viewCount} + 1` })
        .where(
          and(eq(stageProfiles.id, profileId), eq(stageProfiles.status, STAGE_PROFILE_STATUS.PUBLISHED)),
        );
    },
  };
}
