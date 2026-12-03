import { handleSpaLinkClick } from '@web/shared/routing/appRoute.js';
import type { StudioEditorState } from '../../../application/orchestrateStudioActions.js';
import './StudioHeader.css';

interface StudioHeaderProps {
  readonly state: StudioEditorState;
  readonly remainingQuota: number;
  readonly maxDailyQuota?: number | undefined;
  readonly canExport: boolean;
  readonly onSelectPreset: (presetId: string) => void;
  readonly onOpenExport: () => void;
}

function StudioHeaderIdentity(props: {
  readonly state: StudioEditorState;
  readonly onSelectPreset: (presetId: string) => void;
}) {
  const tier = props.state.activePreset?.tier ?? 'free';
  return (
    <div className="vs-studio-header__identity">
      <a className="vs-studio-header__brand" href="/" onClick={(e) => handleSpaLinkClick(e, '/')}>
        VibeStage
      </a>
      <span className="vs-studio-header__sep" aria-hidden="true">
        /
      </span>
      <a
        className="vs-studio-header__gallery-link"
        href="/"
        data-testid="studio-presets-link"
        onClick={(e) => handleSpaLinkClick(e, '/')}
      >
        Presets
      </a>
      <span className="vs-studio-header__sep" aria-hidden="true">
        /
      </span>
      <h1 className="vs-studio-header__title">{props.state.activePreset?.name ?? 'Studio Workbench'}</h1>
      <span className={`vs-studio-badge${tier === 'pro' ? ' vs-studio-badge--pro' : ''}`}>
        {tier.toUpperCase()}
      </span>
      {props.state.presets.length > 0 && props.state.activePreset ? (
        <select
          className="vs-studio-preset-select"
          aria-label="Select scene preset"
          data-testid="studio-preset-select"
          value={props.state.activePreset.id}
          onChange={(event) => props.onSelectPreset(event.target.value)}
        >
          {props.state.presets.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.name}
            </option>
          ))}
        </select>
      ) : null}
    </div>
  );
}

export function StudioHeader({
  state,
  remainingQuota,
  maxDailyQuota = 3,
  canExport,
  onSelectPreset,
  onOpenExport,
}: StudioHeaderProps) {
  return (
    <header className="vs-studio-header">
      <StudioHeaderIdentity state={state} onSelectPreset={onSelectPreset} />
      <div className="vs-studio-header__meta">
        <span className="vs-studio-quota" data-testid="studio-header-quota">
          {remainingQuota}/{maxDailyQuota} exports today
        </span>
        <a
          className="vs-studio-status-link"
          href="/builder"
          data-testid="studio-builder-link"
          onClick={(e) => handleSpaLinkClick(e, '/builder')}
        >
          Stage Builder
        </a>
        <a
          className="vs-studio-status-link"
          href="/settings"
          data-testid="studio-settings-link"
          onClick={(e) => handleSpaLinkClick(e, '/settings')}
        >
          Settings
        </a>
        <a className="vs-studio-status-link" href="/status" onClick={(e) => handleSpaLinkClick(e, '/status')}>
          System Status
        </a>
        <button
          type="button"
          className="vs-studio-export-btn"
          data-testid="studio-header-export-btn"
          disabled={!canExport}
          onClick={onOpenExport}
        >
          Export
        </button>
      </div>
    </header>
  );
}
