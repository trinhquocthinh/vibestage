import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { scenes } from './scenes.js';
import { users } from './users.js';

// Nhóm bảng hồ sơ lưới StageProfile, StageBlock và định danh đã thu hồi (BR-028, BR-053).
export const stageProfiles = sqliteTable(
  'stage_profiles',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id')
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: 'cascade' }),
    handle: text('handle').notNull().unique(),
    displayName: text('display_name').notNull(),
    bio: text('bio'),
    hideFooterBadge: integer('hide_footer_badge').notNull().default(0),
    ogPosterR2Key: text('og_poster_r2_key'),
    status: text('status').notNull(),
    viewCount: integer('view_count').notNull().default(0),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_profiles_handle_status').on(table.handle, table.status),
    check('chk_profiles_hide_footer', sql`${table.hideFooterBadge} IN (0, 1)`),
    check('chk_profiles_status', sql`${table.status} IN ('draft', 'published', 'suspended')`),
  ],
);

export const stageBlocks = sqliteTable(
  'stage_blocks',
  {
    id: text('id').primaryKey(),
    profileId: text('profile_id')
      .notNull()
      .references(() => stageProfiles.id, { onDelete: 'cascade' }),
    sceneId: text('scene_id')
      .notNull()
      .references(() => scenes.id, { onDelete: 'cascade' }),
    gridSpan: text('grid_span').notNull(),
    orderIndex: integer('order_index').notNull(),
    targetUrl: text('target_url'),
    status: text('status').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('idx_blocks_profile_order').on(table.profileId, table.orderIndex),
    check('chk_blocks_grid_span', sql`${table.gridSpan} IN ('1x1', '2x1', '2x2')`),
    check('chk_blocks_status', sql`${table.status} IN ('published', 'archived_by_downgrade')`),
  ],
);

export const revokedHandles = sqliteTable('revoked_handles', {
  handle: text('handle').primaryKey(),
  previousProfileId: text('previous_profile_id').notNull(),
  reason: text('reason').notNull(),
  revokedByAdminEmail: text('revoked_by_admin_email').notNull(),
  createdAt: text('created_at').notNull(),
});
