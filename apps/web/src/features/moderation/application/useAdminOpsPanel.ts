import type { InterfaceLocale } from '@vibestage/contracts/i18n';
import { useEffect, useRef, useState } from 'react';
import type { AdminSectionTab, QuotaPlan, QuotaPolicyDraft } from '../domain/adminOpsViewPolicy.js';
import {
  loadAdminAuditLogs,
  loadAdminQuotaPolicies,
  loadAdminWeeklyMetrics,
  saveAdminQuotaPolicy,
  type AsyncPanelState,
} from './orchestrateAdminOps.js';
import type { AdminOpsApiPort, QuotaPolicyView } from './ports/adminOpsPort.js';
import { createTabLoadCoordinator, type TabLoaderFn } from './tabLoadCoordinator.js';

export type QuotaPlanFeedback = Readonly<
  Partial<Record<QuotaPlan, { readonly kind: 'success' | 'error'; readonly message: string }>>
>;

function useManagedTab<T>(active: boolean, loader: TabLoaderFn<T>, onForbidden: (code: string) => void) {
  const [state, setState] = useState<AsyncPanelState<T>>({ status: 'idle' });
  const [nonce, setNonce] = useState(0);
  const coordinatorRef = useRef<ReturnType<typeof createTabLoadCoordinator<T>> | null>(null);
  coordinatorRef.current ??= createTabLoadCoordinator<T>();

  useEffect(
    () => coordinatorRef.current!.sync(active, nonce, loader, setState, onForbidden),
    // Chỉ đồng bộ khi đổi tab kích hoạt hoặc khi người dùng bấm Refresh/Retry hay mutation làm mất hiệu lực cache (nonce tăng).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [active, nonce],
  );

  return {
    state,
    setState,
    refresh: () => setNonce((n) => n + 1),
    invalidateIfLoaded: () => {
      if (coordinatorRef.current?.hasLoaded()) setNonce((n) => n + 1);
    },
  };
}

function useQuotaPolicySaver(
  port: AdminOpsApiPort,
  locale: InterfaceLocale,
  onForbidden: (code: string) => void,
  onUpdated: (updated: QuotaPolicyView) => void,
) {
  const [savingPlan, setSavingPlan] = useState<QuotaPlan | null>(null);
  const [feedbackByPlan, setFeedbackByPlan] = useState<QuotaPlanFeedback>({});

  const savePolicy = async (plan: QuotaPlan, draft: QuotaPolicyDraft, original: QuotaPolicyView) => {
    if (savingPlan !== null) return;
    setSavingPlan(plan);
    setFeedbackByPlan((prev) => ({ ...prev, [plan]: undefined }));
    const outcome = await saveAdminQuotaPolicy(plan, draft, original, port, locale);
    setSavingPlan(null);
    if (outcome.forbiddenCode) return onForbidden(outcome.forbiddenCode);
    if (!outcome.ok || !outcome.updated) {
      setFeedbackByPlan((prev) => ({ ...prev, [plan]: { kind: 'error', message: outcome.message } }));
      return;
    }
    onUpdated(outcome.updated);
    setFeedbackByPlan((prev) => ({ ...prev, [plan]: { kind: 'success', message: outcome.message } }));
  };

  return { savingPlan, feedbackByPlan, savePolicy };
}

// Hook điều phối 4 tab quản trị S9: tải lười chống race condition, giữ draft khi đổi tab, tự đồng bộ Audit Log sau mutation.
export function useAdminOpsPanel(
  port: AdminOpsApiPort,
  locale: InterfaceLocale,
  onForbidden: (code: string) => void,
) {
  const [activeTab, setActiveTab] = useState<AdminSectionTab>('queue');
  const quotas = useManagedTab(
    activeTab === 'quotas',
    () => loadAdminQuotaPolicies(port, locale),
    onForbidden,
  );
  const funnel = useManagedTab(
    activeTab === 'funnel',
    () => loadAdminWeeklyMetrics(port, locale, 8),
    onForbidden,
  );
  const audit = useManagedTab(activeTab === 'audit', () => loadAdminAuditLogs(port, locale, 50), onForbidden);

  const saver = useQuotaPolicySaver(port, locale, onForbidden, (updated) => {
    quotas.setState((prev) =>
      prev.status === 'ready'
        ? { status: 'ready', data: prev.data.map((i) => (i.plan === updated.plan ? updated : i)) }
        : prev,
    );
    audit.invalidateIfLoaded();
  });

  return {
    activeTab,
    selectTab: (next: AdminSectionTab) => {
      if (next !== activeTab) setActiveTab(next);
    },
    quotasState: quotas.state,
    funnelState: funnel.state,
    auditState: audit.state,
    ...saver,
    refreshQuotas: quotas.refresh,
    refreshFunnel: funnel.refresh,
    refreshAudit: audit.refresh,
    invalidateAudit: audit.invalidateIfLoaded,
  };
}
