import { EN_MODERATION_MESSAGES, type InterfaceLocale } from '@vibestage/contracts/i18n';
import { createWebTranslator } from '@web/shared/i18n/webI18n.js';
import { formatAdminReportSla } from '../../../application/orchestrateAdminModeration.js';
import type { AdminAbuseReportView } from '../../../application/ports/moderationPort.js';

interface AdminQueueTableProps {
  readonly items: readonly AdminAbuseReportView[];
  readonly selectedId: string | null;
  readonly locale: InterfaceLocale;
  readonly nowMs: number;
  readonly onSelect: (id: string) => void;
}

function AdminQueueRow(p: {
  readonly item: AdminAbuseReportView;
  readonly selected: boolean;
  readonly locale: InterfaceLocale;
  readonly nowMs: number;
  readonly onSelect: (id: string) => void;
}) {
  const t = createWebTranslator(EN_MODERATION_MESSAGES, p.locale);
  const sla = formatAdminReportSla(p.item, p.nowMs, p.locale);
  const title =
    p.item.targetType === 'stage_profile' && p.item.targetLabel
      ? `@${p.item.targetLabel}`
      : (p.item.targetLabel ?? p.item.targetId);

  return (
    <tr
      className={`vs-mod-row${p.selected ? ' vs-mod-row--on' : ''}`}
      data-testid={`admin-report-row-${p.item.id}`}
    >
      <td className={`vs-mod-mono vs-mod-sla--${sla.urgency}`}>{sla.text}</td>
      <td>
        <button
          type="button"
          className="vs-mod-row-btn"
          aria-pressed={p.selected}
          onClick={() => p.onSelect(p.item.id)}
        >
          <span className="vs-mod-target-name">{title}</span>
          <span className="vs-mod-mono vs-mod-target-sub">
            {p.item.targetType === 'stage_profile' ? t('targetTypeStage') : t('targetTypeScene')} ·{' '}
            {p.item.targetStatus ?? 'unknown'}
          </span>
        </button>
      </td>
      <td>
        <span className="vs-mod-reason-tag">{p.item.reason}</span>
      </td>
      <td className="vs-mod-mono vs-mod-muted">{p.item.createdAt.slice(0, 16).replace('T', ' ')} UTC</td>
    </tr>
  );
}

// Bảng hàng đợi báo cáo vi phạm sắp theo hạn 24h SLA bên trái Split Workbench S9.
export function AdminModerationQueueTable(p: AdminQueueTableProps) {
  const t = createWebTranslator(EN_MODERATION_MESSAGES, p.locale);
  return (
    <div className="vs-mod-table-wrap" data-testid="admin-moderation-table">
      <table className="vs-mod-table" aria-label={t('queueAriaLabel')}>
        <thead>
          <tr>
            <th>{t('colSla')}</th>
            <th>{t('colTarget')}</th>
            <th>{t('colReason')}</th>
            <th>{t('colReportedAt')}</th>
          </tr>
        </thead>
        <tbody>
          {p.items.map((item) => (
            <AdminQueueRow
              key={item.id}
              item={item}
              selected={item.id === p.selectedId}
              locale={p.locale}
              nowMs={p.nowMs}
              onSelect={p.onSelect}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
