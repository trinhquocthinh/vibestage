import type { InterfaceLocale } from '@vibestage/contracts/i18n';
import { useEffect, useState } from 'react';
import {
  loadAdminModerationQueue,
  submitModerationResolution,
  type AdminModerationViewState,
} from './orchestrateAdminModeration.js';
import type {
  ModerationApiPort,
  ModerationDecision,
  ModerationReportStatus,
} from './ports/moderationPort.js';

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

function useModerationResolutionDraft(
  port: ModerationApiPort,
  locale: InterfaceLocale,
  selectedId: string | null,
  onForbidden: (code: string) => void,
  onSuccessReload: () => void,
) {
  const [resolutionNote, setResolutionNote] = useState('');
  const [submittingDecision, setSubmittingDecision] = useState<ModerationDecision | null>(null);
  const [feedback, setFeedback] = useState<FeedbackBanner>(null);

  const resetDraft = () => {
    setResolutionNote('');
    setFeedback(null);
  };

  const resolveSelected = async (decision: ModerationDecision) => {
    if (!selectedId || submittingDecision) return;
    setSubmittingDecision(decision);
    setFeedback(null);
    const out = await submitModerationResolution(
      { reportId: selectedId, decision, resolutionNote },
      port,
      locale,
    );
    setSubmittingDecision(null);
    if (out.forbiddenCode) return onForbidden(out.forbiddenCode);
    if (!out.ok) return setFeedback({ kind: 'error', message: out.message });
    setResolutionNote('');
    setFeedback({ kind: 'success', message: out.message });
    onSuccessReload();
  };

  return {
    resolutionNote,
    setResolutionNote,
    submittingDecision,
    feedback,
    setFeedback,
    resetDraft,
    resolveSelected,
  };
}

// Hook điều phối trạng thái hàng đợi kiểm duyệt S9: lọc trạng thái, chọn mục & gửi quyết định.
export function useAdminModeration(
  port: ModerationApiPort,
  locale: InterfaceLocale,
  initialState?: AdminModerationViewState,
  nowMsOverride?: number,
) {
  const [statusFilter, setStatusFilterState] = useState<ModerationReportStatus>('open');
  const [reloadNonce, setReloadNonce] = useState(0);
  const q = useModerationQueueLoader(port, locale, statusFilter, reloadNonce, initialState, nowMsOverride);
  const draft = useModerationResolutionDraft(
    port,
    locale,
    q.selectedId,
    (code) => q.setViewState({ status: 'forbidden', code }),
    () => setReloadNonce((n) => n + 1),
  );

  const setStatusFilter = (next: ModerationReportStatus) => {
    if (next === statusFilter) return;
    draft.resetDraft();
    q.setViewState({ status: 'loading' });
    setStatusFilterState(next);
    setReloadNonce((n) => n + 1);
  };
  const selectReport = (reportId: string) => {
    q.setSelectedId(reportId);
    draft.resetDraft();
  };
  const refresh = () => {
    draft.setFeedback(null);
    q.setViewState({ status: 'loading' });
    setReloadNonce((n) => n + 1);
  };
  const selectedReport =
    q.viewState.status === 'ready'
      ? (q.viewState.items.find((i) => i.id === q.selectedId) ?? q.viewState.items[0] ?? null)
      : null;

  return {
    statusFilter,
    viewState: q.viewState,
    selectedReport,
    nowMs: q.nowMs,
    resolutionNote: draft.resolutionNote,
    submittingDecision: draft.submittingDecision,
    feedback: draft.feedback,
    setStatusFilter,
    selectReport,
    setResolutionNote: draft.setResolutionNote,
    refresh,
    resolveSelected: draft.resolveSelected,
  };
}
