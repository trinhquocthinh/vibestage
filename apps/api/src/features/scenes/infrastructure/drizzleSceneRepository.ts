import {
  CornerSignatureModeSchema,
  ERROR_CODE,
  SceneParameterValueMapSchema,
  SceneStatusSchema,
} from '@vibestage/contracts';
import { and, eq } from 'drizzle-orm';
import { createDbClient } from '@api/shared/db/createDbClient.js';
import { scenePosters, scenes } from '@api/shared/db/schema/scenes.js';
import { AppError } from '@api/shared/errors/AppError.js';
import type {
  CreateSceneRecordInput,
  SceneRecord,
  SceneRepositoryPort,
  UpdateSceneRecordInput,
} from '../application/ports/sceneRepositoryPort.js';

type ApiDb = ReturnType<typeof createDbClient>;
type SceneRow = typeof scenes.$inferSelect;
type PosterRow = typeof scenePosters.$inferSelect;

function mapJoinedRowToSceneRecord(sceneRow: SceneRow, posterRow: PosterRow | null): SceneRecord {
  return {
    id: sceneRow.id,
    ownerId: sceneRow.ownerId,
    presetId: sceneRow.presetId,
    schemaVersion: sceneRow.schemaVersion,
    title: sceneRow.title,
    parameters: SceneParameterValueMapSchema.parse(JSON.parse(sceneRow.parametersJson)),
    cornerSignatureMode: CornerSignatureModeSchema.parse(sceneRow.cornerSignatureMode),
    customSignatureHandle: sceneRow.customSignatureHandle,
    allowRemix: sceneRow.allowRemix === 1,
    status: SceneStatusSchema.parse(sceneRow.status),
    remixCount: sceneRow.remixCount,
    poster: posterRow
      ? {
          sceneId: posterRow.sceneId,
          r2Key: posterRow.r2Key,
          contentHash: posterRow.contentHash,
          width: posterRow.width,
          height: posterRow.height,
          updatedAt: posterRow.updatedAt,
        }
      : null,
    createdAt: sceneRow.createdAt,
    updatedAt: sceneRow.updatedAt,
  };
}

async function querySceneById(db: ApiDb, sceneId: string, ownerId?: string): Promise<SceneRecord | null> {
  const condition = ownerId
    ? and(eq(scenes.id, sceneId), eq(scenes.ownerId, ownerId))
    : eq(scenes.id, sceneId);
  const rows = await db
    .select({ scene: scenes, poster: scenePosters })
    .from(scenes)
    .leftJoin(scenePosters, eq(scenes.id, scenePosters.sceneId))
    .where(condition)
    .limit(1);

  const match = rows[0];
  return match ? mapJoinedRowToSceneRecord(match.scene, match.poster) : null;
}

async function insertSceneRecord(db: ApiDb, input: CreateSceneRecordInput): Promise<SceneRecord> {
  await db.insert(scenes).values({
    id: input.id,
    ownerId: input.ownerId,
    presetId: input.presetId,
    schemaVersion: input.schemaVersion,
    title: input.title,
    parametersJson: JSON.stringify(input.parameters),
    cornerSignatureMode: 'platform_badge',
    customSignatureHandle: null,
    allowRemix: 1,
    status: input.status,
    remixCount: 0,
    createdAt: input.createdAt,
    updatedAt: input.updatedAt,
  });

  const created = await querySceneById(db, input.id);
  if (!created) {
    throw new AppError(ERROR_CODE.ERR_INTERNAL, 500, 'An unexpected error occurred.');
  }
  return created;
}

async function persistSceneUpdate(db: ApiDb, input: UpdateSceneRecordInput): Promise<SceneRecord> {
  const updateResult = await db
    .update(scenes)
    .set({
      schemaVersion: input.schemaVersion,
      title: input.title,
      parametersJson: JSON.stringify(input.parameters),
      status: input.status,
      updatedAt: input.updatedAt,
    })
    .where(and(eq(scenes.id, input.id), eq(scenes.ownerId, input.ownerId)));

  if ((updateResult.meta?.changes ?? 0) === 0) {
    throw new AppError(ERROR_CODE.ERR_SCENE_NOT_FOUND, 404, 'The requested scene does not exist.');
  }

  if (input.poster) {
    await db
      .insert(scenePosters)
      .values({
        sceneId: input.id,
        r2Key: input.poster.r2Key,
        contentHash: input.poster.contentHash,
        width: input.poster.width,
        height: input.poster.height,
        updatedAt: input.poster.updatedAt,
      })
      .onConflictDoUpdate({
        target: scenePosters.sceneId,
        set: {
          r2Key: input.poster.r2Key,
          contentHash: input.poster.contentHash,
          width: input.poster.width,
          height: input.poster.height,
          updatedAt: input.poster.updatedAt,
        },
      });
  }

  const updated = await querySceneById(db, input.id, input.ownerId);
  if (!updated) {
    throw new AppError(ERROR_CODE.ERR_SCENE_NOT_FOUND, 404, 'The requested scene does not exist.');
  }
  return updated;
}

// Adapter Drizzle D1 hiện thực SceneRepositoryPort với truy vấn ràng buộc theo owner_id (05-tech-spec §5.1).
export function createDrizzleSceneRepository(dbBinding: D1Database): SceneRepositoryPort {
  const db = createDbClient(dbBinding);
  return {
    findSceneById: (sceneId) => querySceneById(db, sceneId),
    createScene: (input) => insertSceneRecord(db, input),
    updateSceneWithPoster: (input) => persistSceneUpdate(db, input),
  };
}
