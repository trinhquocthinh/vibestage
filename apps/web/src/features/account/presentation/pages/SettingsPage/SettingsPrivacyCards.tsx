import { EN_SETTINGS_MESSAGES, type InterfaceLocale } from '@vibestage/contracts/i18n';
import { createWebTranslator } from '@web/shared/i18n/webI18n.js';
import {
  isExactDeleteConfirmation,
  type SettingsActionOutcome,
} from '../../../application/orchestrateAccountSettings.js';

interface SettingsExportCardProps {
  readonly locale: InterfaceLocale;
  readonly exporting: boolean;
  readonly feedback: SettingsActionOutcome | null;
  readonly onExport: () => void;
}

interface SettingsDangerZoneCardProps {
  readonly locale: InterfaceLocale;
  readonly confirmationText: string;
  readonly deleting: boolean;
  readonly errorMessage: string | null;
  readonly onConfirmationChange: (next: string) => void;
  readonly onDelete: () => void;
}

// Thẻ 3 (S8): Trích xuất toàn bộ dữ liệu cá nhân dạng tệp JSON (SPEC-014, BR-043, TC-039).
export function SettingsExportCard(p: SettingsExportCardProps) {
  const t = createWebTranslator(EN_SETTINGS_MESSAGES, p.locale);
  return (
    <section className="vs-set-card" data-testid="settings-export-card">
      <div>
        <h2 className="vs-set-card__title">{t('exportTitle')}</h2>
        <p className="vs-set-muted">{t('exportDescription')}</p>
      </div>
      <div className="vs-set-profile-row">
        <button
          type="button"
          className="vs-set-btn"
          disabled={p.exporting}
          data-testid="settings-export-btn"
          onClick={p.onExport}
        >
          {p.exporting ? t('exportingButton') : t('exportButton')}
        </button>
        <span className="vs-set-muted vs-set-mono">{t('exportFilename')}</span>
      </div>
      {p.feedback ? (
        <div
          className={`vs-set-banner vs-set-banner--${p.feedback.ok ? 'success' : 'error'}`}
          role={p.feedback.ok ? 'status' : 'alert'}
          data-testid="settings-export-feedback"
        >
          {p.feedback.message}
        </div>
      ) : null}
    </section>
  );
}

// Thẻ 4 (S8): Vùng nguy hiểm xóa cứng tài khoản D1 + R2 yêu cầu nhập đúng "DELETE" (BR-044, TC-040).
export function SettingsDangerZoneCard(p: SettingsDangerZoneCardProps) {
  const t = createWebTranslator(EN_SETTINGS_MESSAGES, p.locale);
  const canDelete = isExactDeleteConfirmation(p.confirmationText) && !p.deleting;

  return (
    <section className="vs-set-card vs-set-card--danger" data-testid="settings-danger-card">
      <div>
        <h2 className="vs-set-card__title vs-set-card__title--danger">{t('dangerTitle')}</h2>
        <p className="vs-set-muted">{t('dangerDescription')}</p>
      </div>
      <div className="vs-set-delete-row">
        <label className="vs-set-sr-only" htmlFor="settings-delete-confirmation">
          {t('deleteInputLabel')}
        </label>
        <input
          id="settings-delete-confirmation"
          type="text"
          className="vs-set-input"
          autoComplete="off"
          placeholder={t('deleteInputPlaceholder')}
          value={p.confirmationText}
          disabled={p.deleting}
          data-testid="settings-delete-input"
          onChange={(e) => p.onConfirmationChange(e.target.value)}
        />
        <button
          type="button"
          className="vs-set-btn vs-set-btn--danger"
          disabled={!canDelete}
          data-testid="settings-delete-btn"
          onClick={p.onDelete}
        >
          {p.deleting ? t('deletingButton') : t('deleteButton')}
        </button>
      </div>
      {p.errorMessage ? (
        <div className="vs-set-banner vs-set-banner--error" role="alert" data-testid="settings-delete-error">
          {p.errorMessage}
        </div>
      ) : null}
    </section>
  );
}
