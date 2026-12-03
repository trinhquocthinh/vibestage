import type { InterfaceLocale } from '@vibestage/contracts/i18n';
import { useEffect, useState } from 'react';
import {
  loadAdminModerationQueue,
  submitModerationResolution,
  type AdminModerationViewState,
} from './orchestrateAdminModeration.js';
import { executeRevokeReportHandle, executeSuspendReportAccount } from './orchestrateAdminOps.js';
import type { AdminOpsApiPort } from './ports/adminOpsPort.js';
import type {
  AdminAbuseReportView,
  ModerationApiPort,
  ModerationDecision,
  ModerationReportStatus,
} from './ports/moderationPort.js';

export type AdminDetailAction = ModerationDecision | 'suspend_account' | 'revoke_handle';
type FeedbackBanner = { readonly kind: 'success' | 'error'; readonly message: string } | null;

function pickSelectedId(next: AdminModerationViewState, prev: string | null): string | null {
  if (next.status !== 'ready') return null;
  return prev && next.items.some((item) => item.id === prev) ? prev : (next.items[0]?.id ?? null);
}

function useModerationQueueLoader(
  port: ModerationApiPort,
  locale: InterfaceLocale,
  statusFilter: ModerationReportStatus,
  reloadNonce: number,
  initialState?: AdminModerationViewState,
  nowMsOverride?: number,
) {
  const [viewState, setViewState] = useState<AdminModerationViewState>(
    () => initialState ?? { status: 'loading' },
  );
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    initialState?.status === 'ready' ? (initialState.items[0]?.id ?? null) : null,
  );
  const [nowMs, setNowMs] = useState<number>(() => nowMsOverride ?? Date.now());

  useEffect(() => {
    if (initialState && reloadNonce === 0 && statusFilter === 'open') return;
    let active = true;
    void loadAdminModerationQueue(statusFilter, port, locale).then((next) => {
      if (!active) return;
      if (nowMsOverride === undefined) setNowMs(Date.now());
      setViewState(next);
      setSelectedId((prev) => pickSelectedId(next, prev));
    });
    return () => {
      active = false;
    };
  }, [initialState, locale, nowMsOverride, port, reloadNonce, statusFilter]);

  return { viewState, setViewState, selectedId, setSelectedId, nowMs: nowMsOverride ?? nowMs };
}

type DraftActionDeps = {
  readonly port: ModerationApiPort;
  readonly opsPort: AdminOpsApiPort;
  readonly locale: InterfaceLocale;
  readonly selectedReport: AdminAbuseReportView | null;
  readonly onForbidden: (code: string) => void;
  readonly onSuccessReload: () => void;
};

function useModerationActionDraft(d: DraftActionDeps) {
  const [resolutionNote, setResolutionNote] = useState('');
  const [submittingAction, setSubmittingAction] = useState<AdminDetailAction | null>(null);
  const [feedback, setFeedback] = useState<FeedbackBanner>(null);

  const runAction = async (
    action: AdminDetailAction,
    exec: () => Promise<{ readonly ok: boolean; readonly message: string; readonly forbiddenCode?: string }>,
  ) => {
    if (submittingAction) return;
    setSubmittingAction(action);
    setFeedback(null);
    const out = await exec();
    setSubmittingAction(null);
    if (out.forbiddenCode) return d.onForbidden(out.forbiddenCode);
    if (!out.ok) return setFeedback({ kind: 'error', message: out.message });
    setResolutionNote('');
    setFeedback({ kind: 'success', message: out.message });
    d.onSuccessReload();
  };

  const r = d.selectedReport;
  return {
    resolutionNote,
    setResolutionNote,
    submittingAction,
    feedback,
    setFeedback,
    resetDraft: () => {
      setResolutionNote('');
      setFeedback(null);
    },
    resolveSelected: (decision: ModerationDecision) =>
      r
        ? runAction(decision, () =>
            submitModerationResolution({ reportId: r.id, decision, resolutionNote }, d.port, d.locale),
          )
        : Promise.resolve(),
    suspendSelectedAccount: () =>
      r?.targetOwnerId
        ? runAction('suspend_account', () =>
            executeSuspendReportAccount(r.targetOwnerId!, resolutionNote, d.opsPort, d.locale),
          )
        : Promise.resolve(),
    revokeSelectedHandle: () =>
      r?.targetType === 'stage_profile'
        ? runAction('revoke_handle', () =>
            executeRevokeReportHandle(r.targetId, resolutionNote, d.opsPort, d.locale),
          )
        : Promise.resolve(),
  };
}

// Hook điều phối trạng thái hàng đợi kiểm duyệt S9: lọc trạng thái, chọn mục, quyết định Suspend/Dismiss & khóa tài khoản/thu hồi handle.
export function useAdminModeration(
  port: ModerationApiPort,
  opsPort: AdminOpsApiPort,
  locale: InterfaceLocale,
  initialState?: AdminModerationViewState,
  nowMsOverride?: number,
  onMutationSuccess?: () => void,
) {
  const [statusFilter, setStatusFilterState] = useState<ModerationReportStatus>('open');
  const [reloadNonce, setReloadNonce] = useState(0);
  const q = useModerationQueueLoader(port, locale, statusFilter, reloadNonce, initialState, nowMsOverride);
  const selectedReport =
    q.viewState.status === 'ready'
      ? (q.viewState.items.find((i) => i.id === q.selectedId) ?? q.viewState.items[0] ?? null)
      : null;
  const markForbidden = (code: string) => q.setViewState({ status: 'forbidden', code });
  const draft = useModerationActionDraft({
    port,
    opsPort,
    locale,
    selectedReport,
    onForbidden: markForbidden,
    onSuccessReload: () => {
      setReloadNonce((n) => n + 1);
      onMutationSuccess?.();
    },
  });

  return {
    statusFilter,
    viewState: q.viewState,
    selectedReport,
    nowMs: q.nowMs,
    resolutionNote: draft.resolutionNote,
    submittingAction: draft.submittingAction,
    feedback: draft.feedback,
    setStatusFilter: (next: ModerationReportStatus) => {
      if (next === statusFilter) return;
      draft.resetDraft();
      q.setViewState({ status: 'loading' });
      setStatusFilterState(next);
      setReloadNonce((n) => n + 1);
    },
    selectReport: (reportId: string) => {
      q.setSelectedId(reportId);
      draft.resetDraft();
    },
    setResolutionNote: draft.setResolutionNote,
    refresh: () => {
      draft.setFeedback(null);
      q.setViewState({ status: 'loading' });
      setReloadNonce((n) => n + 1);
    },
    resolveSelected: draft.resolveSelected,
    suspendSelectedAccount: draft.suspendSelectedAccount,
    revokeSelectedHandle: draft.revokeSelectedHandle,
  };
}
