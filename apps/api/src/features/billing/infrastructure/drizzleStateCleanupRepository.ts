import type {
  DowngradeUserInput,
  DowngradeUserOutcome,
  StateCleanupRepositoryPort,
} from '../application/ports/stateCleanupPort.js';
import type { DowngradeStageBlockCandidate } from '../domain/cronRetentionPolicy.js';

const DEFAULT_FREE_MAX_STAGE_BLOCKS = 3;
const SQL_IN_CHUNK_SIZE = 80;
const ROWID_PAGE_SIZE = 5_000;
const EXPIRED_PRO_EXISTS_CLAUSE =
  "EXISTS (SELECT 1 FROM users WHERE id = ? AND subscription_plan = 'pro' AND subscription_expires_at IS NOT NULL AND subscription_expires_at <= ?)";

const REFERENCED_R2_QUERIES = [
  'SELECT rowid AS rid, r2_key AS r2Key FROM media_assets WHERE r2_key IS NOT NULL AND rowid > ?1 ORDER BY rowid ASC LIMIT ?2',
  'SELECT rowid AS rid, r2_key AS r2Key FROM scene_posters WHERE r2_key IS NOT NULL AND rowid > ?1 ORDER BY rowid ASC LIMIT ?2',
  'SELECT rowid AS rid, og_poster_r2_key AS r2Key FROM stage_profiles WHERE og_poster_r2_key IS NOT NULL AND rowid > ?1 ORDER BY rowid ASC LIMIT ?2',
] as const;

function readChanges(result: D1Result): number {
  return typeof result.meta.changes === 'number' ? result.meta.changes : 0;
}

function buildArchiveBlockStatements(db: D1Database, input: DowngradeUserInput): D1PreparedStatement[] {
  const statements: D1PreparedStatement[] = [];
  for (let i = 0; i < input.blockIdsToArchive.length; i += SQL_IN_CHUNK_SIZE) {
    const chunk = input.blockIdsToArchive.slice(i, i + SQL_IN_CHUNK_SIZE);
    const placeholders = chunk.map(() => '?').join(', ');
    statements.push(
      db
        .prepare(
          `UPDATE stage_blocks SET status = 'archived_by_downgrade' WHERE status = 'published' AND ${EXPIRED_PRO_EXISTS_CLAUSE} AND id IN (${placeholders})`,
        )
        .bind(input.userId, input.nowIso, ...chunk),
    );
  }
  return statements;
}

// Chống TOCTOU race condition: kiểm điều kiện pro hết hạn trên từng bảng con TRƯỚC khi hạ users ở câu cuối trong cùng batch.
async function runDowngradeBatch(db: D1Database, input: DowngradeUserInput): Promise<DowngradeUserOutcome> {
  const blockStatements = buildArchiveBlockStatements(db, input);
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `UPDATE stage_profiles SET hide_footer_badge = 0, updated_at = ? WHERE owner_id = ? AND ${EXPIRED_PRO_EXISTS_CLAUSE}`,
      )
      .bind(input.nowIso, input.userId, input.userId, input.nowIso),
    db
      .prepare(
        `UPDATE scenes SET status = 'archived_by_downgrade', updated_at = ? WHERE owner_id = ? AND status = 'published' AND ${EXPIRED_PRO_EXISTS_CLAUSE} AND preset_id IN (SELECT id FROM scene_presets WHERE tier = 'pro')`,
      )
      .bind(input.nowIso, input.userId, input.userId, input.nowIso),
    ...blockStatements,
    db
      .prepare(
        "UPDATE users SET subscription_plan = 'free', subscription_expires_at = NULL, updated_at = ?1 WHERE id = ?2 AND subscription_plan = 'pro' AND subscription_expires_at IS NOT NULL AND subscription_expires_at <= ?1",
      )
      .bind(input.nowIso, input.userId),
  ];

  const results = await db.batch(statements);
  const userUpdateResult = results[results.length - 1];
  const downgraded = userUpdateResult ? readChanges(userUpdateResult) > 0 : false;
  const archivedScenes = results[1] ? readChanges(results[1]) : 0;
  let archivedBlocks = 0;
  for (let i = 2; i < 2 + blockStatements.length; i += 1) {
    const res = results[i];
    if (res) archivedBlocks += readChanges(res);
  }
  return { downgraded, archivedScenes, archivedBlocks };
}

async function queryPublishedStageBlocksForUser(
  db: D1Database,
  userId: string,
): Promise<readonly DowngradeStageBlockCandidate[]> {
  const { results } = await db
    .prepare(
      `SELECT sb.id AS id, sp.tier AS presetTier
       FROM stage_blocks sb
       INNER JOIN stage_profiles pr ON pr.id = sb.profile_id
       INNER JOIN scenes s ON s.id = sb.scene_id
       INNER JOIN scene_presets sp ON sp.id = s.preset_id
       WHERE pr.owner_id = ?1 AND sb.status = 'published'
       ORDER BY sb.order_index ASC, sb.id ASC`,
    )
    .bind(userId)
    .all<{ id: string; presetTier: string }>();
  return results.map((row) => ({
    id: row.id,
    presetTier: row.presetTier === 'pro' ? 'pro' : 'free',
  }));
}

async function collectR2KeysByRowId(db: D1Database, sqlQuery: string, out: Set<string>): Promise<void> {
  let lastRowId = 0;
  while (true) {
    const { results } = await db
      .prepare(sqlQuery)
      .bind(lastRowId, ROWID_PAGE_SIZE)
      .all<{ rid: number; r2Key: string }>();
    for (const row of results) {
      out.add(row.r2Key);
      lastRowId = row.rid;
    }
    if (results.length < ROWID_PAGE_SIZE) break;
  }
}

async function queryReferencedR2Keys(db: D1Database): Promise<ReadonlySet<string>> {
  const keys = new Set<string>();
  for (const sqlQuery of REFERENCED_R2_QUERIES) {
    await collectR2KeysByRowId(db, sqlQuery, keys);
  }
  return keys;
}

// Adapter D1 triển khai 6 tác vụ dọn dẹp, hạ gói nguyên tử chống TOCTOU & phân trang theo rowid cho 3 bảng R2 (TR-4, TC-057).
export function createDrizzleStateCleanupRepository(db: D1Database): StateCleanupRepositoryPort {
  return {
    async deleteExpiredDailyExportQuotas(cutoffUtcDate: string): Promise<number> {
      const res = await db
        .prepare('DELETE FROM daily_export_quotas WHERE utc_date < ?1')
        .bind(cutoffUtcDate)
        .run();
      return readChanges(res);
    },
    async deleteExpiredRateLimitBuckets(cutoffEpochSec: number): Promise<number> {
      const res = await db
        .prepare('DELETE FROM rate_limit_buckets WHERE window_start_epoch < ?1')
        .bind(cutoffEpochSec)
        .run();
      return readChanges(res);
    },
    async deleteExpiredSessions(nowIso: string): Promise<number> {
      const res = await db.prepare('DELETE FROM sessions WHERE expires_at <= ?1').bind(nowIso).run();
      return readChanges(res);
    },
    async deleteExpiredProductEvents(cutoffUtcDate: string): Promise<number> {
      const res = await db
        .prepare('DELETE FROM product_events WHERE utc_date < ?1')
        .bind(cutoffUtcDate)
        .run();
      return readChanges(res);
    },
    async purgeAllWaitlistSignups(): Promise<number> {
      const res = await db.prepare('DELETE FROM waitlist_signups').run();
      return readChanges(res);
    },
    async getFreeMaxActiveStageBlocks(): Promise<number> {
      const row = await db
        .prepare(
          "SELECT max_active_stage_blocks AS maxBlocks FROM quota_policies WHERE plan = 'free' LIMIT 1",
        )
        .first<{ maxBlocks: number }>();
      return typeof row?.maxBlocks === 'number' && Number.isFinite(row.maxBlocks)
        ? row.maxBlocks
        : DEFAULT_FREE_MAX_STAGE_BLOCKS;
    },
    async listExpiredProUserIds(nowIso: string): Promise<readonly string[]> {
      const { results } = await db
        .prepare(
          "SELECT id FROM users WHERE subscription_plan = 'pro' AND subscription_expires_at IS NOT NULL AND subscription_expires_at <= ?1",
        )
        .bind(nowIso)
        .all<{ id: string }>();
      return results.map((row) => row.id);
    },
    listPublishedStageBlocksForUser: (userId) => queryPublishedStageBlocksForUser(db, userId),
    downgradeExpiredProUser: (input) => runDowngradeBatch(db, input),
    listReferencedR2Keys: () => queryReferencedR2Keys(db),
  };
}
