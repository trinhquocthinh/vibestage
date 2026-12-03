import {
  ERROR_CODE,
  ScenePresetTierSchema,
  SceneStatusSchema,
  StageBlockStatusSchema,
  StageGridSpanSchema,
  StageProfileStatusSchema,
} from '@vibestage/contracts';
import { asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { createDbClient } from '@api/shared/db/createDbClient.js';
import { scenePosters, scenePresets, sceneRemixes, scenes } from '@api/shared/db/schema/scenes.js';
import { revokedHandles, stageBlocks, stageProfiles } from '@api/shared/db/schema/stages.js';
import { AppError } from '@api/shared/errors/AppError.js';
import type {
  OwnerSceneSummaryRecord,
  StageProfileRecord,
  StageProfileRepositoryPort,
  StageSceneOwnershipRecord,
  UpsertStageProfileWithBlocksInput,
} from '../application/ports/stageProfileRepositoryPort.js';

type ApiDb = ReturnType<typeof createDbClient>;
type StageProfileRow = typeof stageProfiles.$inferSelect;
type StageBlockRow = typeof stageBlocks.$inferSelect;

// Chia lô giữ số tham số SQL luôn dưới trần cứng 100 biến của Cloudflare D1 (10×8+2 = 82, 90+3 = 93).
const BLOCK_INSERT_CHUNK_SIZE = 10;
const SCENE_ID_IN_CHUNK_SIZE = 90;
const NOT_SUSPENDED_SQL =
  "EXISTS (SELECT 1 FROM stage_profiles sp WHERE sp.id = ? AND sp.owner_id = ? AND sp.status != 'suspended')";

function chunkItems<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function mapStageProfileRecord(p: StageProfileRow, blockRows: readonly StageBlockRow[]): StageProfileRecord {
  return {
    id: p.id,
    ownerId: p.ownerId,
    handle: p.handle,
    displayName: p.displayName,
    bio: p.bio,
    hideFooterBadge: p.hideFooterBadge === 1,
    ogPosterR2Key: p.ogPosterR2Key,
    status: StageProfileStatusSchema.parse(p.status),
    viewCount: p.viewCount,
    blocks: blockRows.map((b) => ({
      id: b.id,
      profileId: b.profileId,
      sceneId: b.sceneId,
      gridSpan: StageGridSpanSchema.parse(b.gridSpan),
      orderIndex: b.orderIndex,
      targetUrl: b.targetUrl,
      status: StageBlockStatusSchema.parse(b.status),
      createdAt: b.createdAt,
    })),
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

async function queryProfileByOwnerId(db: ApiDb, ownerId: string): Promise<StageProfileRecord | null> {
  const [profileRow] = await db
    .select()
    .from(stageProfiles)
    .where(eq(stageProfiles.ownerId, ownerId))
    .limit(1);
  if (!profileRow) return null;

  const blockRows = await db
    .select()
    .from(stageBlocks)
    .where(eq(stageBlocks.profileId, profileRow.id))
    .orderBy(asc(stageBlocks.orderIndex), asc(stageBlocks.id));
  return mapStageProfileRecord(profileRow, blockRows);
}

function buildUpsertProfileStatement(
  dbBinding: D1Database,
  i: UpsertStageProfileWithBlocksInput,
): D1PreparedStatement {
  const args = [
    i.id,
    i.ownerId,
    i.handle,
    i.displayName,
    i.bio,
    i.hideFooterBadge ? 1 : 0,
    i.ogPosterR2Key,
    i.status,
    i.createdAt,
    i.updatedAt,
    i.ownerId,
  ];
  return dbBinding
    .prepare(
      `INSERT INTO stage_profiles (id, owner_id, handle, display_name, bio, hide_footer_badge, og_poster_r2_key, status, view_count, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
       ON CONFLICT (id) DO UPDATE SET
         handle = excluded.handle, display_name = excluded.display_name, bio = excluded.bio,
         hide_footer_badge = excluded.hide_footer_badge, og_poster_r2_key = excluded.og_poster_r2_key,
         status = excluded.status, updated_at = excluded.updated_at
       WHERE stage_profiles.owner_id = ? AND stage_profiles.status != 'suspended'`,
    )
    .bind(...args);
}

function buildBlockInsertChunkStatement(
  dbBinding: D1Database,
  input: UpsertStageProfileWithBlocksInput,
  chunk: UpsertStageProfileWithBlocksInput['blocks'],
): D1PreparedStatement {
  const placeholders = chunk.map(() => '(?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
  const params: unknown[] = [];
  for (const b of chunk) {
    params.push(b.id, input.id, b.sceneId, b.gridSpan, b.orderIndex, b.targetUrl, b.status, b.createdAt);
  }
  params.push(input.id, input.ownerId);
  return dbBinding
    .prepare(
      `WITH incoming(id, profile_id, scene_id, grid_span, order_index, target_url, status, created_at) AS (VALUES ${placeholders})
       INSERT INTO stage_blocks (id, profile_id, scene_id, grid_span, order_index, target_url, status, created_at)
       SELECT id, profile_id, scene_id, grid_span, order_index, target_url, status, created_at
       FROM incoming WHERE ${NOT_SUSPENDED_SQL}`,
    )
    .bind(...params);
}

function buildUpsertBatchStatements(
  dbBinding: D1Database,
  input: UpsertStageProfileWithBlocksInput,
): D1PreparedStatement[] {
  const statements: D1PreparedStatement[] = [
    buildUpsertProfileStatement(dbBinding, input),
    // Chỉ xóa khối 'published' để bảo toàn các khối 'archived_by_downgrade' (BR-017, SPEC-012).
    dbBinding
      .prepare(
        `DELETE FROM stage_blocks WHERE profile_id = ? AND status = 'published' AND ${NOT_SUSPENDED_SQL}`,
      )
      .bind(input.id, input.id, input.ownerId),
  ];

  const activeSceneIds = input.blocks.map((block) => block.sceneId);
  for (const sceneChunk of chunkItems(activeSceneIds, SCENE_ID_IN_CHUNK_SIZE)) {
    const placeholders = sceneChunk.map(() => '?').join(', ');
    statements.push(
      dbBinding
        .prepare(
          `DELETE FROM stage_blocks WHERE profile_id = ? AND scene_id IN (${placeholders}) AND ${NOT_SUSPENDED_SQL}`,
        )
        .bind(input.id, ...sceneChunk, input.id, input.ownerId),
    );
  }

  for (const blockChunk of chunkItems(input.blocks, BLOCK_INSERT_CHUNK_SIZE)) {
    statements.push(buildBlockInsertChunkStatement(dbBinding, input, blockChunk));
  }
  return statements;
}

async function persistProfileWithBlocks(
  db: ApiDb,
  dbBinding: D1Database,
  input: UpsertStageProfileWithBlocksInput,
): Promise<StageProfileRecord> {
  await dbBinding.batch(buildUpsertBatchStatements(dbBinding, input));

  const saved = await queryProfileByOwnerId(db, input.ownerId);
  if (!saved) {
    throw new AppError(ERROR_CODE.ERR_INTERNAL, 500, 'An unexpected error occurred.');
  }
  if (saved.status === 'suspended') {
    throw new AppError(
      ERROR_CODE.ERR_RESOURCE_SUSPENDED,
      403,
      'This resource has been suspended due to a policy violation.',
    );
  }
  return saved;
}

async function queryOwnerScenesWithSummary(
  db: ApiDb,
  ownerId: string,
): Promise<readonly OwnerSceneSummaryRecord[]> {
  const rows = await db
    .select({
      sceneId: scenes.id,
      title: scenes.title,
      presetId: scenes.presetId,
      status: scenes.status,
      remixCount: sql<number>`MAX(${scenes.remixCount}, COUNT(${sceneRemixes.id}))`,
      posterR2Key: scenePosters.r2Key,
    })
    .from(scenes)
    .leftJoin(scenePosters, eq(scenes.id, scenePosters.sceneId))
    .leftJoin(sceneRemixes, eq(scenes.id, sceneRemixes.sourceSceneId))
    .where(eq(scenes.ownerId, ownerId))
    .groupBy(scenes.id, scenePosters.r2Key)
    .orderBy(desc(scenes.updatedAt), asc(scenes.id));

  return rows.map((row) => ({
    sceneId: row.sceneId,
    title: row.title,
    presetId: row.presetId,
    status: SceneStatusSchema.parse(row.status),
    remixCount: Number(row.remixCount ?? 0),
    posterR2Key: row.posterR2Key ?? null,
  }));
}

async function queryScenesByIds(
  db: ApiDb,
  sceneIds: readonly string[],
): Promise<readonly StageSceneOwnershipRecord[]> {
  if (sceneIds.length === 0) return [];
  const results: StageSceneOwnershipRecord[] = [];
  for (const chunk of chunkItems(sceneIds, SCENE_ID_IN_CHUNK_SIZE)) {
    const rows = await db
      .select({
        id: scenes.id,
        ownerId: scenes.ownerId,
        status: scenes.status,
        presetTier: scenePresets.tier,
      })
      .from(scenes)
      .innerJoin(scenePresets, eq(scenes.presetId, scenePresets.id))
      .where(inArray(scenes.id, chunk));
    for (const row of rows) {
      results.push({
        id: row.id,
        ownerId: row.ownerId,
        status: SceneStatusSchema.parse(row.status),
        presetTier: ScenePresetTierSchema.parse(row.presetTier),
      });
    }
  }
  return results;
}

// Adapter Drizzle + D1 hiện thực StageProfileRepositoryPort với ghi nguyên tử theo lô dưới trần 100 biến D1.
export function createDrizzleStageProfileRepository(dbBinding: D1Database): StageProfileRepositoryPort {
  const db = createDbClient(dbBinding);
  return {
    findByOwnerId: (ownerId) => queryProfileByOwnerId(db, ownerId),
    async findByHandle(handle) {
      const [row] = await db
        .select({ id: stageProfiles.id, ownerId: stageProfiles.ownerId, handle: stageProfiles.handle })
        .from(stageProfiles)
        .where(sql`${stageProfiles.handle} = ${handle} COLLATE NOCASE`)
        .limit(1);
      return row ?? null;
    },
    async isHandleRevoked(handle) {
      const rows = await db
        .select({ handle: revokedHandles.handle })
        .from(revokedHandles)
        .where(sql`${revokedHandles.handle} = ${handle} COLLATE NOCASE`)
        .limit(1);
      return rows.length > 0;
    },
    findScenesByIds: (sceneIds) => queryScenesByIds(db, sceneIds),
    listOwnerScenesWithSummary: (ownerId) => queryOwnerScenesWithSummary(db, ownerId),
    upsertProfileWithBlocks: (input) => persistProfileWithBlocks(db, dbBinding, input),
  };
}
