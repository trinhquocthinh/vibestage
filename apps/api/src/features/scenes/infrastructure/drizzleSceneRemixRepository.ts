import {
  CornerSignatureModeSchema,
  HeroKeyframeSchema,
  ParameterGroupsSchema,
  ScenePresetStatusSchema,
  ScenePresetTierSchema,
  SceneStatusSchema,
  SUBSCRIPTION_PLAN,
  type SceneParameterValueMap,
} from '@vibestage/contracts';
import { eq } from 'drizzle-orm';
import { createDbClient } from '@api/shared/db/createDbClient.js';
import { scenePresets, scenes } from '@api/shared/db/schema/scenes.js';
import { users } from '@api/shared/db/schema/users.js';
import type {
  PersistRemixSceneInput,
  RemixSourceRecord,
  SceneRemixRepositoryPort,
} from '../application/ports/sceneRemixRepositoryPort.js';

type ApiDb = ReturnType<typeof createDbClient>;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function parsePlan(raw: string): 'free' | 'pro' {
  return raw === SUBSCRIPTION_PLAN.PRO ? SUBSCRIPTION_PLAN.PRO : SUBSCRIPTION_PLAN.FREE;
}

function parseAccountStatus(raw: string): 'active' | 'suspended' {
  return raw === 'active' ? 'active' : 'suspended';
}

// Parse an toàn parameters_json hỏng/legacy: chỉ giữ nguyên thủy string|boolean|finite number, tránh nổ 500 trước khi sanitizer chạy.
function parseSceneParametersSafe(rawJson: string): SceneParameterValueMap {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {};
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return {};
  }
  const safe: SceneParameterValueMap = {};
  for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(key)) continue;
    if (typeof value === 'string' || typeof value === 'boolean') {
      Object.defineProperty(safe, key, { value, enumerable: true, writable: true, configurable: true });
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      Object.defineProperty(safe, key, {
        value: value === 0 ? 0 : value,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  }
  return safe;
}

async function queryRemixSource(db: ApiDb, sceneId: string): Promise<RemixSourceRecord | null> {
  const rows = await db
    .select({
      scene: scenes,
      ownerPlan: users.subscriptionPlan,
      ownerAccountStatus: users.accountStatus,
      preset: scenePresets,
    })
    .from(scenes)
    .innerJoin(users, eq(scenes.ownerId, users.id))
    .innerJoin(scenePresets, eq(scenes.presetId, scenePresets.id))
    .where(eq(scenes.id, sceneId))
    .limit(1);

  const row = rows[0];
  if (!row) return null;

  return {
    sourceOwnerPlan: parsePlan(row.ownerPlan),
    sourceOwnerAccountStatus: parseAccountStatus(row.ownerAccountStatus),
    scene: {
      id: row.scene.id,
      ownerId: row.scene.ownerId,
      presetId: row.scene.presetId,
      schemaVersion: row.scene.schemaVersion,
      title: row.scene.title,
      parameters: parseSceneParametersSafe(row.scene.parametersJson),
      cornerSignatureMode: CornerSignatureModeSchema.parse(row.scene.cornerSignatureMode),
      customSignatureHandle: row.scene.customSignatureHandle,
      allowRemix: row.scene.allowRemix === 1,
      status: SceneStatusSchema.parse(row.scene.status),
      remixCount: row.scene.remixCount,
      poster: null,
      createdAt: row.scene.createdAt,
      updatedAt: row.scene.updatedAt,
    },
    preset: {
      id: row.preset.id,
      slug: row.preset.slug,
      nameEn: row.preset.nameEn,
      nameVi: row.preset.nameVi,
      category: row.preset.category,
      tier: ScenePresetTierSchema.parse(row.preset.tier),
      status: ScenePresetStatusSchema.parse(row.preset.status),
      licenseVerified: row.preset.licenseVerified === 1,
      licenseSource: row.preset.licenseSource,
      schemaVersion: row.preset.schemaVersion,
      parameterGroups: ParameterGroupsSchema.parse(JSON.parse(row.preset.parameterSchemaJson)),
      heroKeyframe: HeroKeyframeSchema.parse(JSON.parse(row.preset.heroKeyframeJson)),
      thumbnailUrl: null,
      createdAt: row.preset.createdAt,
    },
  };
}

async function persistRemixBatch(dbBinding: D1Database, input: PersistRemixSceneInput): Promise<boolean> {
  // Tổng 17 biến SQL trong batch nguyên tử (<< trần 100 biến D1), khóa chống TOCTOU race condition.
  const insertSceneStmt = dbBinding
    .prepare(
      `INSERT INTO scenes (
        id, owner_id, preset_id, schema_version, title, parameters_json,
        corner_signature_mode, custom_signature_handle, allow_remix,
        status, remix_count, created_at, updated_at
      )
      SELECT ?, ?, ?, ?, ?, ?, 'platform_badge', NULL, 1, 'draft', 0, ?, ?
      FROM scenes s
      INNER JOIN users u ON u.id = s.owner_id
      INNER JOIN scene_presets p ON p.id = s.preset_id
      WHERE s.id = ?
        AND s.status = 'published'
        AND u.account_status = 'active'
        AND p.license_verified = 1
        AND p.status = 'active'
        AND (u.subscription_plan != 'pro' OR s.allow_remix = 1)
        AND (p.tier != 'pro' OR u.subscription_plan = 'pro')`,
    )
    .bind(
      input.newSceneId,
      input.ownerId,
      input.presetId,
      input.schemaVersion,
      input.title,
      JSON.stringify(input.parameters),
      input.createdAt,
      input.createdAt,
      input.sourceSceneId,
    );

  const insertRemixStmt = dbBinding
    .prepare(
      `INSERT INTO scene_remixes (id, source_scene_id, remixed_scene_id, remixer_user_id, created_at)
       SELECT ?, ?, ?, ?, ?
       WHERE EXISTS (SELECT 1 FROM scenes WHERE id = ?)`,
    )
    .bind(
      input.remixRecordId,
      input.sourceSceneId,
      input.newSceneId,
      input.ownerId,
      input.createdAt,
      input.newSceneId,
    );

  const incrementCountStmt = dbBinding
    .prepare(
      `UPDATE scenes SET remix_count = remix_count + 1
       WHERE id = ? AND status = 'published' AND EXISTS (SELECT 1 FROM scenes WHERE id = ?)`,
    )
    .bind(input.sourceSceneId, input.newSceneId);

  const results = await dbBinding.batch([insertSceneStmt, insertRemixStmt, incrementCountStmt]);
  return (results[0]?.meta?.changes ?? 0) > 0;
}

// Adapter Drizzle D1 hiện thực SceneRemixRepositoryPort: đọc nguồn remix và ghi batch nguyên tử chống TOCTOU (SPEC-009).
export function createDrizzleSceneRemixRepository(dbBinding: D1Database): SceneRemixRepositoryPort {
  const db = createDbClient(dbBinding);
  return {
    findRemixSourceBySceneId: (sceneId) => queryRemixSource(db, sceneId),
    persistRemixScene: (input) => persistRemixBatch(dbBinding, input),
  };
}
