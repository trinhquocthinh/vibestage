import { ensureDailyMeasurementId } from '@web/shared/analytics/measurementSession.js';
import {
  AccountSettingsApiError,
  type AccountSessionSnapshot,
  type AccountSessionUserView,
  type AccountSettingsPort,
} from '../application/ports/accountSettingsPort.js';
import type { AccountStageOverviewInput } from '../domain/accountSettingsPolicy.js';

const isRec = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const asStr = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);

async function parseJsonSafe(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

function throwSettingsError(payload: unknown, status: number, fallback: string): never {
  if (isRec(payload) && isRec(payload.error)) {
    const code = asStr(payload.error.code);
    const message = asStr(payload.error.message);
    if (code && message) throw new AccountSettingsApiError(code, status, message);
  }
  const code =
    status === 401 ? 'ERR_UNAUTHORIZED' : status === 403 ? 'ERR_ACCOUNT_SUSPENDED' : 'ERR_INTERNAL';
  throw new AccountSettingsApiError(code, status, fallback);
}

function parseUser(raw: unknown): AccountSessionUserView | null {
  if (!isRec(raw)) return null;
  const id = asStr(raw.id);
  const email = asStr(raw.email);
  const displayName = asStr(raw.displayName);
  const createdAt = asStr(raw.createdAt);
  if (!id || !email || !displayName || !createdAt) return null;
  return {
    id,
    email,
    displayName,
    avatarUrl: typeof raw.avatarUrl === 'string' ? raw.avatarUrl : null,
    subscriptionPlan: raw.subscriptionPlan === 'pro' ? 'pro' : 'free',
    preferredLocale: raw.preferredLocale === 'vi' ? 'vi' : 'en',
    createdAt,
  };
}

function parseStageOverview(raw: unknown): AccountStageOverviewInput {
  if (!isRec(raw)) return { profile: null, profileViews: 0, scenes: [] };
  const profileRec = isRec(raw.profile) ? raw.profile : null;
  const profileHandle = profileRec ? asStr(profileRec.handle) : null;
  const blocks =
    profileRec && Array.isArray(profileRec.blocks)
      ? profileRec.blocks
          .filter(isRec)
          .map((b) => ({ status: typeof b.status === 'string' ? b.status : 'draft' }))
      : [];
  const scenes = Array.isArray(raw.scenes)
    ? raw.scenes.filter(isRec).map((s) => ({
        remixCount: typeof s.remixCount === 'number' && Number.isFinite(s.remixCount) ? s.remixCount : 0,
      }))
    : [];
  const profileViews =
    typeof raw.profileViews === 'number' && Number.isFinite(raw.profileViews) ? raw.profileViews : 0;
  return {
    profile: profileHandle ? { handle: profileHandle, blocks } : null,
    profileViews,
    scenes,
  };
}

function saveJsonFileInBrowser(rawJson: string, filename: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const blob = new Blob([rawJson], { type: 'application/json;charset=utf-8' });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1_000);
  }
}

// Adapter HTTP 0-Zod cho trang Cài đặt Tài khoản S8 (/settings).
export function createHttpAccountSettingsAdapter(): AccountSettingsPort {
  return {
    async getSession(): Promise<AccountSessionSnapshot> {
      const res = await fetch('/api/v1/auth/session', { method: 'GET', credentials: 'include' });
      const payload = await parseJsonSafe(res);
      if (!res.ok) throwSettingsError(payload, res.status, 'Unable to read current session.');
      if (!isRec(payload))
        throw new AccountSettingsApiError('ERR_INTERNAL', 500, 'Unexpected session payload.');
      return {
        authenticated: payload.authenticated === true,
        user: parseUser(payload.user),
        proIntentRecorded: payload.proIntentRecorded === true,
      };
    },
    async getMyStageOverview(): Promise<AccountStageOverviewInput> {
      const res = await fetch('/api/v1/stage-profiles/me', { method: 'GET', credentials: 'include' });
      const payload = await parseJsonSafe(res);
      if (!res.ok) throwSettingsError(payload, res.status, 'Unable to load account statistics.');
      return parseStageOverview(payload);
    },
    async recordProIntentClick(): Promise<void> {
      const nowMs = Date.now();
      ensureDailyMeasurementId(nowMs);
      const res = await fetch('/api/v1/events', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          events: [{ name: 'pro_intent_clicked', occurredAtMs: nowMs, props: { ref: 'settings' } }],
        }),
      });
      if (!res.ok) throwSettingsError(await parseJsonSafe(res), res.status, 'Unable to record Pro interest.');
    },
    async downloadAccountExportJson(): Promise<string> {
      const res = await fetch('/api/v1/accounts/me/export', { method: 'GET', credentials: 'include' });
      if (!res.ok)
        throwSettingsError(await parseJsonSafe(res), res.status, 'Unable to export personal data.');
      return res.text();
    },
    saveJsonFile: saveJsonFileInBrowser,
    async deleteAccount(confirmationText: string): Promise<void> {
      const res = await fetch('/api/v1/accounts/me', {
        method: 'DELETE',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmationText }),
      });
      if (!res.ok) throwSettingsError(await parseJsonSafe(res), res.status, 'Unable to delete account.');
    },
    async logout(): Promise<void> {
      await fetch('/api/v1/auth/logout', { method: 'POST', credentials: 'include' });
    },
  };
}
