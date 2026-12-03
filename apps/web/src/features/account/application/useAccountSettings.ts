import type { InterfaceLocale } from '@vibestage/contracts/i18n';
import { useEffect, useRef, useState } from 'react';
import { navigateToAppRoute } from '@web/shared/routing/appRoute.js';
import {
  executeAccountDeletion,
  executeAccountExport,
  loadAccountSettings,
  recordProUpgradeIntent,
  type AccountSettingsViewState,
  type SettingsActionOutcome,
} from './orchestrateAccountSettings.js';
import type { AccountSettingsPort } from './ports/accountSettingsPort.js';

function useDangerAndSignOutHandlers(port: AccountSettingsPort, locale: InterfaceLocale) {
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  const handleDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    setDeleteError(null);
    const out = await executeAccountDeletion(deleteConfirm, port, locale);
    setDeleting(false);
    if (!out.ok) return setDeleteError(out.message);
    navigateToAppRoute('/');
  };

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await port.logout();
    } finally {
      setSigningOut(false);
      navigateToAppRoute('/');
    }
  };

  return { deleteConfirm, setDeleteConfirm, deleting, deleteError, signingOut, handleDelete, handleSignOut };
}

function usePlanAndExportHandlers(
  port: AccountSettingsPort,
  locale: InterfaceLocale,
  viewState: AccountSettingsViewState,
  setViewState: React.Dispatch<React.SetStateAction<AccountSettingsViewState>>,
) {
  const [upgradingPro, setUpgradingPro] = useState(false);
  const [proError, setProError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportFeedback, setExportFeedback] = useState<SettingsActionOutcome | null>(null);

  const handleUpgradePro = async () => {
    if (upgradingPro || viewState.status !== 'ready') return;
    setUpgradingPro(true);
    setProError(null);
    const out = await recordProUpgradeIntent(viewState.proIntentRecorded, port, locale);
    setUpgradingPro(false);
    if (!out.ok) return setProError(out.errorMessage ?? null);
    setViewState((prev) => (prev.status === 'ready' ? { ...prev, proIntentRecorded: true } : prev));
  };

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    setExportFeedback(null);
    const out = await executeAccountExport(port, locale);
    setExporting(false);
    setExportFeedback(out);
  };

  return { upgradingPro, proError, exporting, exportFeedback, handleUpgradePro, handleExport };
}

// Hook mỏng điều phối trang /settings S8: tải phiên + thống kê, chuyển hướng /login nếu chưa đăng nhập, chạy fake-door/export/delete/logout.
export function useAccountSettings(
  port: AccountSettingsPort,
  locale: InterfaceLocale,
  initialState?: AccountSettingsViewState,
) {
  const [viewState, setViewState] = useState<AccountSettingsViewState>(
    () => initialState ?? { status: 'loading' },
  );
  const [reloadNonce, setReloadNonce] = useState(0);
  const localeRef = useRef(locale);
  useEffect(() => {
    localeRef.current = locale;
  }, [locale]);

  useEffect(() => {
    if (initialState && reloadNonce === 0) return;
    let alive = true;
    void loadAccountSettings(port, localeRef.current).then((next) => {
      if (!alive) return;
      if (next.status === 'unauthenticated') {
        navigateToAppRoute('/login?next=%2Fsettings');
        return;
      }
      setViewState(next);
    });
    return () => {
      alive = false;
    };
  }, [initialState, port, reloadNonce]);

  const planAndExport = usePlanAndExportHandlers(port, locale, viewState, setViewState);
  const dangerAndOut = useDangerAndSignOutHandlers(port, locale);
  return {
    viewState,
    retry: () => {
      setViewState({ status: 'loading' });
      setReloadNonce((n) => n + 1);
    },
    ...planAndExport,
    ...dangerAndOut,
  };
}
