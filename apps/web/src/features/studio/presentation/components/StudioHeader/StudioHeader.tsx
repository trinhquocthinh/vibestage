import type { MouseEvent } from 'react';
import { navigateToAppRoute } from '@web/shared/routing/appRoute.js';
import type { StudioEditorState } from '../../../application/orchestrateStudioActions.js';
import './StudioHeader.css';

interface StudioHeaderProps {
  readonly state: StudioEditorState;
  readonly remainingQuota: number;
  readonly canExport: boolean;
  readonly onSelectPreset: (presetId: string) => void;
  readonly onOpenExport: () => void;
}

function handleSpaClick(event: MouseEvent<HTMLAnchorElement>, path: string): void {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
  event.preventDefault();
  navigateToAppRoute(path);
}

function StudioHeaderIdentity(props: {
  readonly state: StudioEditorState;
  readonly onSelectPreset: (presetId: string) => void;
}) {
  const tier = props.state.activePreset?.tier ?? 'free';
  return (
    <div className="vs-studio-header__identity">
      <a className="vs-studio-header__brand" href="/" onClick={(e) => handleSpaClick(e, '/')}>
        VibeStage
      </a>
      <span className="vs-studio-header__sep" aria-hidden="true">
        /
      </span>
      <a
        className="vs-studio-header__gallery-link"
        href="/"
        data-testid="studio-presets-link"
        onClick={(e) => handleSpaClick(e, '/')}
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
  canExport,
  onSelectPreset,
  onOpenExport,
}: StudioHeaderProps) {
  return (
    <header className="vs-studio-header">
      <StudioHeaderIdentity state={state} onSelectPreset={onSelectPreset} />
      <div className="vs-studio-header__meta">
        <span className="vs-studio-quota" data-testid="studio-header-quota">
          {remainingQuota}/3 exports today
        </span>
        <a className="vs-studio-status-link" href="/status" onClick={(e) => handleSpaClick(e, '/status')}>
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
