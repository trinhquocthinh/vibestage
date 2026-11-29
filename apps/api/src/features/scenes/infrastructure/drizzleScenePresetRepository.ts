import {
  HeroKeyframeSchema,
  ParameterGroupsSchema,
  ScenePresetStatusSchema,
  ScenePresetTierSchema,
} from '@vibestage/contracts';
import { asc, eq } from 'drizzle-orm';
import { createDbClient } from '@api/shared/db/createDbClient.js';
import { scenePresets } from '@api/shared/db/schema/scenes.js';
import type {
  ScenePresetRecord,
  ScenePresetRepositoryPort,
} from '../application/ports/scenePresetRepositoryPort.js';

type PresetRow = typeof scenePresets.$inferSelect;

function mapRowToPresetRecord(row: PresetRow): ScenePresetRecord {
  return {
    id: row.id,
    slug: row.slug,
    nameEn: row.nameEn,
    nameVi: row.nameVi,
    category: row.category,
    tier: ScenePresetTierSchema.parse(row.tier),
    status: ScenePresetStatusSchema.parse(row.status),
    licenseVerified: row.licenseVerified === 1,
    licenseSource: row.licenseSource,
    schemaVersion: row.schemaVersion,
    parameterGroups: ParameterGroupsSchema.parse(JSON.parse(row.parameterSchemaJson)),
    heroKeyframe: HeroKeyframeSchema.parse(JSON.parse(row.heroKeyframeJson)),
    thumbnailUrl: null,
    createdAt: row.createdAt,
  };
}

// Adapter Drizzle D1 hiện thực ScenePresetRepositoryPort.
export function createDrizzleScenePresetRepository(dbBinding: D1Database): ScenePresetRepositoryPort {
  const db = createDbClient(dbBinding);

  return {
    async listAllPresets(): Promise<readonly ScenePresetRecord[]> {
      const rows = await db
        .select()
        .from(scenePresets)
        .orderBy(asc(scenePresets.createdAt), asc(scenePresets.id));
      return rows.map(mapRowToPresetRecord);
    },

    async findPresetById(presetId: string): Promise<ScenePresetRecord | null> {
      const rows = await db.select().from(scenePresets).where(eq(scenePresets.id, presetId)).limit(1);
      const match = rows[0];
      return match ? mapRowToPresetRecord(match) : null;
    },
  };
}
