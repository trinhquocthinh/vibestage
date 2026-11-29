import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { users } from './users.js';

// Nhóm bảng kho mẫu, tệp ảnh cá nhân, thực thể Scene trung tâm, Poster và Remix (BR-001..008, BR-033).
export const scenePresets = sqliteTable(
  'scene_presets',
  {
    id: text('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    nameEn: text('name_en').notNull(),
    nameVi: text('name_vi').notNull(),
    category: text('category').notNull(),
    tier: text('tier').notNull(),
    status: text('status').notNull(),
    licenseVerified: integer('license_verified').notNull().default(0),
    licenseSource: text('license_source').notNull(),
    schemaVersion: integer('schema_version').notNull().default(1),
    parameterSchemaJson: text('parameter_schema_json').notNull(),
    heroKeyframeJson: text('hero_keyframe_json').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('idx_presets_status_tier').on(table.status, table.tier),
    check('chk_presets_tier', sql`${table.tier} IN ('free', 'pro')`),
    check('chk_presets_status', sql`${table.status} IN ('draft', 'active', 'deprecated')`),
    check('chk_presets_license_verified', sql`${table.licenseVerified} IN (0, 1)`),
  ],
);

export const mediaAssets = sqliteTable(
  'media_assets',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    r2Key: text('r2_key').notNull().unique(),
    mimeType: text('mime_type').notNull(),
    byteSize: integer('byte_size').notNull(),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('idx_media_owner').on(table.ownerId),
    check('chk_media_mime', sql`${table.mimeType} IN ('image/png', 'image/jpeg', 'image/webp')`),
  ],
);

export const scenes = sqliteTable(
  'scenes',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    presetId: text('preset_id')
      .notNull()
      .references(() => scenePresets.id, { onDelete: 'restrict' }),
    schemaVersion: integer('schema_version').notNull().default(1),
    title: text('title').notNull(),
    parametersJson: text('parameters_json').notNull(),
    cornerSignatureMode: text('corner_signature_mode').notNull().default('platform_badge'),
    customSignatureHandle: text('custom_signature_handle'),
    allowRemix: integer('allow_remix').notNull().default(1),
    status: text('status').notNull(),
    remixCount: integer('remix_count').notNull().default(0),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_scenes_owner_status').on(table.ownerId, table.status),
    check(
      'chk_scenes_signature',
      sql`${table.cornerSignatureMode} IN ('platform_badge', 'custom_handle', 'none')`,
    ),
    check('chk_scenes_allow_remix', sql`${table.allowRemix} IN (0, 1)`),
    check(
      'chk_scenes_status',
      sql`${table.status} IN ('draft', 'published', 'archived_by_downgrade', 'suspended')`,
    ),
  ],
);

export const scenePosters = sqliteTable('scene_posters', {
  sceneId: text('scene_id')
    .primaryKey()
    .references(() => scenes.id, { onDelete: 'cascade' }),
  r2Key: text('r2_key').notNull().unique(),
  contentHash: text('content_hash').notNull(),
  width: integer('width').notNull(),
  height: integer('height').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const sceneRemixes = sqliteTable(
  'scene_remixes',
  {
    id: text('id').primaryKey(),
    sourceSceneId: text('source_scene_id').references(() => scenes.id, { onDelete: 'set null' }),
    remixedSceneId: text('remixed_scene_id')
      .notNull()
      .references(() => scenes.id, { onDelete: 'cascade' }),
    remixerUserId: text('remixer_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('idx_remixes_source').on(table.sourceSceneId),
    index('idx_remixes_remixer').on(table.remixerUserId),
  ],
);
