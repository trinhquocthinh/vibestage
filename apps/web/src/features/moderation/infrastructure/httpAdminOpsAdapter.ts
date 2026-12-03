import type {
  AdminAuditLogView,
  AdminOpsApiPort,
  QuotaPolicyView,
  RevokeHandleResultView,
  SuspendAccountResultView,
  UpdateQuotaPolicyPatch,
  WeeklyFunnelPointView,
  WeeklyMetricsView,
} from '../application/ports/adminOpsPort.js';
import { ModerationApiError } from '../application/ports/moderationPort.js';
import type { QuotaPlan } from '../domain/adminOpsViewPolicy.js';

const PLANS = new Set<string>(['guest', 'free', 'pro']);

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const asStr = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);
const asNum = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

async function readJsonSafe(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

function throwOpsError(payload: unknown, status: number, fallback: string): never {
  if (isRecord(payload) && isRecord(payload.error)) {
    const code = asStr(payload.error.code);
    const message = asStr(payload.error.message);
    if (code && message) throw new ModerationApiError(code, status, message);
  }
  const code =
    status === 401 ? 'ERR_ACCESS_JWT_INVALID' : status === 403 ? 'ERR_FORBIDDEN_ADMIN_ONLY' : 'ERR_INTERNAL';
  throw new ModerationApiError(code, status, fallback);
}

function parseQuotaPolicy(raw: unknown): QuotaPolicyView {
  const invalid = () => new ModerationApiError('ERR_INTERNAL', 500, 'Unexpected quota policy payload.');
  if (!isRecord(raw)) throw invalid();
  const plan = asStr(raw.plan);
  const maxDailySocialExports = asNum(raw.maxDailySocialExports);
  const maxActiveStageBlocks = asNum(raw.maxActiveStageBlocks);
  const maxCarouselSlides = asNum(raw.maxCarouselSlides);
  const maxUploadBytes = asNum(raw.maxUploadBytes);
  const maxDailyExportsPerNetwork = asNum(raw.maxDailyExportsPerNetwork);
  const updatedAt = asStr(raw.updatedAt);
  if (
    !plan ||
    !PLANS.has(plan) ||
    maxDailySocialExports === null ||
    maxActiveStageBlocks === null ||
    maxCarouselSlides === null ||
    maxUploadBytes === null ||
    maxDailyExportsPerNetwork === null ||
    !updatedAt
  ) {
    throw invalid();
  }
  return {
    plan: plan as QuotaPlan,
    maxDailySocialExports,
    maxActiveStageBlocks,
    maxCarouselSlides,
    maxUploadBytes,
    maxDailyExportsPerNetwork,
    updatedAt,
  };
}

function parseFunnelPoint(raw: unknown): WeeklyFunnelPointView {
  const invalid = () => new ModerationApiError('ERR_INTERNAL', 500, 'Unexpected weekly metrics payload.');
  if (!isRecord(raw) || !isRecord(raw.signupSources)) throw invalid();
  const weekStartUtc = asStr(raw.weekStartUtc);
  const openedSessions = asNum(raw.openedSessions);
  const activated60sSessions = asNum(raw.activated60sSessions);
  const activationRate60s = asNum(raw.activationRate60s);
  const totalSignups = asNum(raw.totalSignups);
  const viralSignups = asNum(raw.viralSignups);
  const viralSignupRate = asNum(raw.viralSignupRate);
  const proIntentCount = asNum(raw.proIntentCount);
  if (
    !weekStartUtc ||
    openedSessions === null ||
    activated60sSessions === null ||
    activationRate60s === null ||
    totalSignups === null ||
    viralSignups === null ||
    viralSignupRate === null ||
    proIntentCount === null
  ) {
    throw invalid();
  }
  const signupSources: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw.signupSources)) {
    const n = asNum(v);
    if (n !== null) signupSources[k] = n;
  }
  return {
    weekStartUtc,
    openedSessions,
    activated60sSessions,
    activationRate60s,
    totalSignups,
    viralSignups,
    viralSignupRate,
    signupSources,
    proIntentCount,
  };
}

function parseAuditLog(raw: unknown): AdminAuditLogView {
  const invalid = () => new ModerationApiError('ERR_INTERNAL', 500, 'Unexpected audit log payload.');
  if (!isRecord(raw)) throw invalid();
  const id = asStr(raw.id);
  const adminEmail = asStr(raw.adminEmail);
  const action = asStr(raw.action);
  const targetType = asStr(raw.targetType);
  const targetId = asStr(raw.targetId);
  const createdAt = asStr(raw.createdAt);
  const note = raw.note === null ? null : typeof raw.note === 'string' ? raw.note : undefined;
  if (!id || !adminEmail || !action || !targetType || !targetId || !createdAt || note === undefined) {
    throw invalid();
  }
  return { id, adminEmail, action, targetType, targetId, note, createdAt };
}

async function requestAdminJson(
  url: string,
  method: 'GET' | 'POST' | 'PATCH',
  fallback: string,
  body?: unknown,
): Promise<unknown> {
  const res = await fetch(url, {
    method,
    credentials: 'include',
    ...(body === undefined
      ? {}
      : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  const payload = await readJsonSafe(res);
  if (!res.ok) throwOpsError(payload, res.status, fallback);
  return payload;
}

async function fetchSuspendUser(userId: string, reason: string): Promise<SuspendAccountResultView> {
  const payload = await requestAdminJson(
    `/api/v1/admin/users/${encodeURIComponent(userId)}/suspend`,
    'POST',
    'Unable to suspend user account.',
    { reason },
  );
  if (!isRecord(payload) || payload.suspended !== true || !asStr(payload.userId)) {
    throw new ModerationApiError('ERR_INTERNAL', 500, 'Unexpected suspend user payload.');
  }
  return {
    suspended: true,
    userId: String(payload.userId),
    blockedIdentityCount: asNum(payload.blockedIdentityCount) ?? 0,
  };
}

async function fetchRevokeHandle(profileId: string, reason: string): Promise<RevokeHandleResultView> {
  const payload = await requestAdminJson(
    `/api/v1/admin/stage-profiles/${encodeURIComponent(profileId)}/revoke-handle`,
    'POST',
    'Unable to revoke stage handle.',
    { reason },
  );
  const temporaryHandle = isRecord(payload) ? asStr(payload.temporaryHandle) : null;
  const revokedHandle = isRecord(payload) ? asStr(payload.revokedHandle) : null;
  if (!isRecord(payload) || payload.revoked !== true || !temporaryHandle || !revokedHandle) {
    throw new ModerationApiError('ERR_INTERNAL', 500, 'Unexpected revoke handle payload.');
  }
  return { revoked: true, profileId, revokedHandle, temporaryHandle };
}

async function fetchWeeklyMetrics(weeks: number): Promise<WeeklyMetricsView> {
  const payload = await requestAdminJson(
    `/api/v1/admin/metrics/weekly?weeks=${encodeURIComponent(String(weeks))}`,
    'GET',
    'Unable to load weekly metrics.',
  );
  const totalEvents = isRecord(payload) ? asNum(payload.totalEvents) : null;
  if (!isRecord(payload) || !Array.isArray(payload.weeks) || totalEvents === null) {
    throw new ModerationApiError('ERR_INTERNAL', 500, 'Unexpected weekly metrics response.');
  }
  return {
    totalEvents,
    weeks: payload.weeks.map(parseFunnelPoint),
  };
}

// Adapter HTTP 0-Zod cho các API quản trị mở rộng S9 (Quota Policies, Suspend Account, Revoke Handle, Weekly Funnel, Audit Log).
export function createHttpAdminOpsAdapter(): AdminOpsApiPort {
  return {
    async listQuotaPolicies() {
      const payload = await requestAdminJson(
        '/api/v1/admin/quota-policies',
        'GET',
        'Unable to load quota policies.',
      );
      if (!isRecord(payload) || !Array.isArray(payload.items)) {
        throw new ModerationApiError('ERR_INTERNAL', 500, 'Unexpected quota policies response.');
      }
      return payload.items.map(parseQuotaPolicy);
    },
    async updateQuotaPolicy(plan: QuotaPlan, patch: UpdateQuotaPolicyPatch) {
      const payload = await requestAdminJson(
        `/api/v1/admin/quota-policies/${encodeURIComponent(plan)}`,
        'PATCH',
        'Unable to update quota policy.',
        patch,
      );
      return parseQuotaPolicy(payload);
    },
    suspendUserAccount: fetchSuspendUser,
    revokeStageHandle: fetchRevokeHandle,
    getWeeklyMetrics: (weeks = 8) => fetchWeeklyMetrics(weeks),
    async listAuditLogs(limit = 50) {
      const payload = await requestAdminJson(
        `/api/v1/admin/audit-logs?limit=${encodeURIComponent(String(limit))}`,
        'GET',
        'Unable to load audit logs.',
      );
      if (!isRecord(payload) || !Array.isArray(payload.items)) {
        throw new ModerationApiError('ERR_INTERNAL', 500, 'Unexpected audit log response.');
      }
      return payload.items.map(parseAuditLog);
    },
  };
}
