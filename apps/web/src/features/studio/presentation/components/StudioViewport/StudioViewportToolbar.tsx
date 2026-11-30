export type ViewportDisplayMode = 'web' | 'carousel';
export type ViewportPhase = 'mounting' | 'live' | 'fallback';

export function ViewportStatusLayer(props: {
  readonly phase: ViewportPhase;
  readonly presetName: string;
  readonly fallbackReason: string | null;
  readonly publishedPosterUrl: string | null;
}) {
  if (props.phase === 'mounting') {
    return (
      <div className="vs-viewport__overlay" role="status" aria-live="polite">
        <span className="vs-viewport__spinner" aria-hidden="true" />
        <p className="vs-viewport__status-text">Initializing 3D scene...</p>
      </div>
    );
  }
  if (props.phase !== 'fallback') return null;

  return (
    <div className="vs-viewport__fallback" role="status">
      <p className="vs-viewport__fallback-banner">{props.fallbackReason}</p>
      {props.publishedPosterUrl ? (
        <img
          className="vs-viewport__fallback-poster"
          src={props.publishedPosterUrl}
          alt={`Static HeroKeyframe poster for ${props.presetName}`}
        />
      ) : (
        <p className="vs-viewport__fallback-hint">
          HeroKeyframe static poster will appear here once published.
        </p>
      )}
    </div>
  );
}

interface StudioViewportToolbarProps {
  readonly phase: ViewportPhase;
  readonly displayMode: ViewportDisplayMode;
  readonly tiltEnabled: boolean;
  readonly tiltNote: string | null;
  readonly onToggleDisplayMode: () => void;
  readonly onToggleTiltSensor: () => void;
}

export function StudioViewportToolbar({
  phase,
  displayMode,
  tiltEnabled,
  tiltNote,
  onToggleDisplayMode,
  onToggleTiltSensor,
}: StudioViewportToolbarProps) {
  return (
    <>
      <div className="vs-viewport__toolbar" role="toolbar" aria-label="Viewport display controls">
        <button
          type="button"
          className={`vs-viewport__tool-btn${displayMode === 'carousel' ? ' vs-viewport__tool-btn--active' : ''}`}
          aria-pressed={displayMode === 'carousel'}
          data-testid="viewport-mode-toggle"
          onClick={onToggleDisplayMode}
        >
          {displayMode === 'carousel' ? 'Carousel 4:5' : 'Web'}
        </button>
        <button
          type="button"
          className={`vs-viewport__tool-btn${tiltEnabled ? ' vs-viewport__tool-btn--active' : ''}`}
          aria-pressed={tiltEnabled}
          data-testid="viewport-tilt-toggle"
          disabled={phase !== 'live'}
          onClick={onToggleTiltSensor}
        >
          {tiltEnabled ? 'Tilt Sensor: ON' : 'Tilt Sensor'}
        </button>
      </div>

      {tiltNote ? (
        <span className="vs-viewport__tilt-note" role="status">
          {tiltNote}
        </span>
      ) : null}

      <div className="vs-viewport__hud" aria-hidden="true">
        <span className="vs-viewport__chip">HERO 1080×1350</span>
        <span className="vs-viewport__chip">{phase === 'live' ? 'WEBGL LIVE' : phase.toUpperCase()}</span>
      </div>
    </>
  );
}
