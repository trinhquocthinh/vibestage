import { EN_ADMIN_OPS_MESSAGES, type InterfaceLocale } from '@vibestage/contracts/i18n';
import { createWebTranslator } from '@web/shared/i18n/webI18n.js';
import { canRevokeReportHandle, canSuspendReportAccount } from '../../../application/orchestrateAdminOps.js';
import type { AdminAbuseReportView } from '../../../application/ports/moderationPort.js';
import type { AdminDetailAction } from '../../../application/useAdminModeration.js';

interface AdminOwnerActionsProps {
  readonly report: AdminAbuseReportView;
  readonly locale: InterfaceLocale;
  readonly busy: boolean;
  readonly submittingAction: AdminDetailAction | null;
  readonly onSuspendAccount: () => void;
  readonly onRevokeHandle: () => void;
}

// Khối thao tác mở rộng Suspend Account (TC-069) & Revoke Handle (TC-072) trong panel chi tiết báo cáo S9.
export function AdminOwnerActions(p: AdminOwnerActionsProps) {
  const tOps = createWebTranslator(EN_ADMIN_OPS_MESSAGES, p.locale);
  const canSuspend = canSuspendReportAccount(p.report);
  const canRevoke = canRevokeReportHandle(p.report);
  const isAccountSuspended = p.report.targetOwnerAccountStatus === 'suspended';
  const isHandleRevoked =
    p.report.targetType === 'stage_profile' &&
    Boolean(p.report.targetLabel?.trim().toLowerCase().startsWith('revoked-'));

  if (!canSuspend && !canRevoke && !isAccountSuspended && !isHandleRevoked) return null;

  return (
    <div className="vs-ops-owner-box" data-testid="admin-owner-actions">
      <div className="vs-ops-owner-hd">
        <span className="vs-mod-lbl">{tOps('ownerSectionHeading')}</span>
        {isAccountSuspended ? (
          <span className="vs-mod-pill vs-mod-pill--danger" data-testid="admin-account-suspended-badge">
            {tOps('accountSuspendedBadge')}
          </span>
        ) : null}
        {isHandleRevoked ? (
          <span className="vs-mod-pill" data-testid="admin-handle-revoked-badge">
            {tOps('handleRevokedBadge')}
          </span>
        ) : null}
      </div>
      {canSuspend || canRevoke ? (
        <div className="vs-mod-actions">
          {canSuspend ? (
            <button
              type="button"
              className="vs-mod-btn vs-mod-btn--danger"
              disabled={p.busy}
              data-testid="admin-suspend-account-btn"
              onClick={p.onSuspendAccount}
            >
              {p.submittingAction === 'suspend_account'
                ? tOps('suspendingAccountButton')
                : tOps('suspendAccountButton')}
            </button>
          ) : null}
          {canRevoke ? (
            <button
              type="button"
              className="vs-mod-btn"
              disabled={p.busy}
              data-testid="admin-revoke-handle-btn"
              onClick={p.onRevokeHandle}
            >
              {p.submittingAction === 'revoke_handle'
                ? tOps('revokingHandleButton')
                : tOps('revokeHandleButton')}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
