import {
  computeCleanupCutoffs,
  selectBlocksToArchiveOnDowngrade,
  selectOrphanR2Keys,
} from '../domain/cronRetentionPolicy.js';
import type { OrphanR2StoragePort, StateCleanupRepositoryPort } from './ports/stateCleanupPort.js';

const R2_LIST_MAX_PAGES = 1_000;
const R2_DELETE_CHUNK_SIZE = 1_000;

export interface CleanupExpiredStateInput {
  readonly now: Date;
  readonly publicBetaOpenedAtIso?: string;
  readonly repo: StateCleanupRepositoryPort;
  readonly storage: OrphanR2StoragePort;
}

export interface CleanupExecutionSummary {
  readonly deletedQuotas: number;
  readonly deletedRateLimitBuckets: number;
  readonly deletedSessions: number;
  readonly deletedProductEvents: number;
  readonly deletedWaitlistSignups: number;
  readonly downgradedUsers: number;
  readonly archivedScenes: number;
  readonly archivedBlocks: number;
  readonly deletedR2Orphans: number;
  readonly r2ScanTruncated: boolean;
}

async function downgradeExpiredProSubscriptions(
  nowIso: string,
  repo: StateCleanupRepositoryPort,
): Promise<{ downgradedUsers: number; archivedScenes: number; archivedBlocks: number }> {
  const expiredUserIds = await repo.listExpiredProUserIds(nowIso);
  if (expiredUserIds.length === 0) {
    return { downgradedUsers: 0, archivedScenes: 0, archivedBlocks: 0 };
  }
  const freeMaxBlocks = await repo.getFreeMaxActiveStageBlocks();
  let downgradedUsers = 0;
  let archivedScenes = 0;
  let archivedBlocks = 0;

  for (const userId of expiredUserIds) {
    const publishedBlocks = await repo.listPublishedStageBlocksForUser(userId);
    const blockIdsToArchive = selectBlocksToArchiveOnDowngrade(publishedBlocks, freeMaxBlocks);
    const outcome = await repo.downgradeExpiredProUser({ userId, blockIdsToArchive, nowIso });
    if (outcome.downgraded) {
      downgradedUsers += 1;
    }
    archivedScenes += outcome.archivedScenes;
    archivedBlocks += outcome.archivedBlocks;
  }

  return { downgradedUsers, archivedScenes, archivedBlocks };
}

async function purgeOrphanR2Objects(
  orphanCutoffMs: number,
  repo: StateCleanupRepositoryPort,
  storage: OrphanR2StoragePort,
): Promise<{ deletedR2Orphans: number; r2ScanTruncated: boolean }> {
  const referencedKeys = await repo.listReferencedR2Keys();
  const pendingDelete: string[] = [];
  let deletedR2Orphans = 0;
  let cursor: string | undefined;
  let truncated = false;

  for (let pageIndex = 0; pageIndex < R2_LIST_MAX_PAGES; pageIndex += 1) {
    const page = await storage.listObjectsPage(cursor);
    const orphans = selectOrphanR2Keys(page.objects, referencedKeys, orphanCutoffMs);
    pendingDelete.push(...orphans);

    while (pendingDelete.length >= R2_DELETE_CHUNK_SIZE) {
      const chunk = pendingDelete.splice(0, R2_DELETE_CHUNK_SIZE);
      await storage.deleteObjects(chunk);
      deletedR2Orphans += chunk.length;
    }

    if (!page.truncated || !page.cursor) {
      truncated = false;
      break;
    }
    cursor = page.cursor;
    truncated = true;
  }

  if (pendingDelete.length > 0) {
    await storage.deleteObjects(pendingDelete);
    deletedR2Orphans += pendingDelete.length;
  }

  return { deletedR2Orphans, r2ScanTruncated: truncated };
}

// Use-case Cron 02:00 UTC thực thi tuần tự 6 tác vụ dọn bảng rác/sessions/events/waitlist, hạ gói quá hạn & dọn R2 mồ côi (TC-057).
export async function cleanupExpiredState(input: CleanupExpiredStateInput): Promise<CleanupExecutionSummary> {
  const cutoffs = computeCleanupCutoffs(input.now, input.publicBetaOpenedAtIso);

  const deletedQuotas = await input.repo.deleteExpiredDailyExportQuotas(cutoffs.quotaCutoffUtcDate);
  const deletedRateLimitBuckets = await input.repo.deleteExpiredRateLimitBuckets(
    cutoffs.rateLimitCutoffEpochSec,
  );
  const deletedSessions = await input.repo.deleteExpiredSessions(cutoffs.sessionCutoffIso);
  const deletedProductEvents = await input.repo.deleteExpiredProductEvents(cutoffs.eventsCutoffUtcDate);
  const deletedWaitlistSignups = cutoffs.shouldPurgeWaitlist ? await input.repo.purgeAllWaitlistSignups() : 0;
  const downgradeStats = await downgradeExpiredProSubscriptions(cutoffs.sessionCutoffIso, input.repo);
  const r2Stats = await purgeOrphanR2Objects(cutoffs.r2OrphanCutoffMs, input.repo, input.storage);

  return {
    deletedQuotas,
    deletedRateLimitBuckets,
    deletedSessions,
    deletedProductEvents,
    deletedWaitlistSignups,
    ...downgradeStats,
    ...r2Stats,
  };
}
