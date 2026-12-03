import { handleSpaLinkClick } from '@web/shared/routing/appRoute.js';
import type {
  PublishedSceneSnapshot,
  StudioParamGroup,
  StudioParamValue,
} from '../../../application/orchestrateStudioActions.js';
import { StudioParameterField } from './StudioParameterField.js';
import './StudioControlsPanel.css';

interface StudioControlsPanelProps {
  readonly title: string;
  readonly titleError: string | null;
  readonly parameterGroups: readonly StudioParamGroup[];
  readonly draftInputs: Readonly<Record<string, StudioParamValue>>;
  readonly fieldErrors: Readonly<Record<string, string>>;
  readonly isPublishing: boolean;
  readonly isUnpublishing?: boolean | undefined;
  readonly publishError: string | null;
  readonly handoffNotice: string | null;
  readonly publishedScene: PublishedSceneSnapshot | null;
  readonly onTitleChange: (nextTitle: string) => void;
  readonly onParameterChange: (paramKey: string, rawValue: StudioParamValue) => void;
  readonly onOpenExport: () => void;
  readonly onPublish: () => void;
  readonly onUnpublishScene?: (() => void) | undefined;
}

function SceneTitleSection({
  title,
  titleError,
  onTitleChange,
}: {
  readonly title: string;
  readonly titleError: string | null;
  readonly onTitleChange: (nextTitle: string) => void;
}) {
  return (
    <section className="vs-controls__group">
      <h2 className="vs-controls__group-title">Scene</h2>
      <div className="vs-field">
        <div className="vs-field__header">
          <label className="vs-field__label" htmlFor="studio-scene-title">
            Scene Title
          </label>
          <span className="vs-mono-metric">{title.trim().length}/100</span>
        </div>
        <input
          id="studio-scene-title"
          type="text"
          className={`vs-input${titleError ? ' vs-input--error' : ''}`}
          value={title}
          aria-invalid={Boolean(titleError)}
          onChange={(event) => onTitleChange(event.target.value)}
        />
        {titleError ? (
          <p className="vs-field__error" role="alert">
            {titleError}
          </p>
        ) : null}
      </div>
    </section>
  );
}

const SCENE_CARD_TITLE: Record<PublishedSceneSnapshot['status'], string> = {
  published: 'Published R2 Poster',
  draft: 'Saved Scene Draft',
  archived_by_downgrade: 'Archived Scene',
  suspended: 'Suspended Scene',
};

function PublishedPosterCard({ scene }: { readonly scene: PublishedSceneSnapshot }) {
  return (
    <section
      className="vs-poster-card"
      data-testid="studio-saved-scene-card"
      aria-labelledby="published-r2-poster-heading"
    >
      <div className="vs-poster-card__header">
        <h2 id="published-r2-poster-heading" className="vs-poster-card__title">
          {SCENE_CARD_TITLE[scene.status]}
        </h2>
        <span
          className={`vs-poster-card__status vs-poster-card__status--${scene.status}`}
          data-testid="studio-saved-scene-status"
        >
          {scene.status.toUpperCase()}
        </span>
      </div>
      <dl className="vs-poster-card__meta">
        <div>
          <dt>Scene ID</dt>
          <dd className="vs-mono-metric">{scene.id}</dd>
        </div>
        {scene.poster ? (
          <div>
            <dt>R2 Key</dt>
            <dd className="vs-mono-metric">{scene.poster.r2Key}</dd>
          </div>
        ) : null}
      </dl>
      {scene.poster ? (
        <>
          <img className="vs-poster-card__img" src={scene.poster.url} alt="Published ScenePoster from R2" />
          <a className="vs-poster-card__link" href={scene.poster.url} target="_blank" rel="noreferrer">
            Open R2 Poster ({scene.poster.width}×{scene.poster.height})
          </a>
        </>
      ) : null}
      <a
        className="vs-poster-card__link"
        href="/builder"
        data-testid="studio-manage-builder-link"
        onClick={(e) => handleSpaLinkClick(e, '/builder')}
      >
        Manage in Stage Builder →
      </a>
    </section>
  );
}

function StudioActionsFooter(p: {
  readonly handoffNotice: string | null;
  readonly publishError: string | null;
  readonly isPublishing: boolean;
  readonly isUnpublishing: boolean;
  readonly isSuspended: boolean;
  readonly canRevertToDraft: boolean;
  readonly hasValidationErrors: boolean;
  readonly onOpenExport: () => void;
  readonly onPublish: () => void;
  readonly onUnpublishScene?: (() => void) | undefined;
}) {
  const busy = p.isPublishing || p.isUnpublishing;
  return (
    <div className="vs-controls__actions">
      {p.handoffNotice ? (
        <p className="vs-handoff-warning" role="status" data-testid="studio-pro-draft-warning">
          {p.handoffNotice}
        </p>
      ) : null}
      {p.publishError ? (
        <p className="vs-publish-error" role="alert" data-testid="studio-publish-error">
          {p.publishError}
        </p>
      ) : null}
      <button
        type="button"
        className="vs-btn-primary"
        data-testid="studio-open-export-btn"
        disabled={p.hasValidationErrors}
        onClick={p.onOpenExport}
      >
        Export Image
      </button>
      <button
        type="button"
        className="vs-btn-secondary"
        data-testid="studio-save-scene-btn"
        disabled={busy || p.isSuspended || p.hasValidationErrors}
        onClick={p.onPublish}
      >
        {p.isPublishing ? 'Publishing Scene...' : 'Save & Publish Scene'}
      </button>
      {p.canRevertToDraft && p.onUnpublishScene ? (
        <button
          type="button"
          className="vs-btn-secondary"
          data-testid="studio-unpublish-scene-btn"
          disabled={busy}
          onClick={p.onUnpublishScene}
        >
          {p.isUnpublishing ? 'Reverting to Draft...' : 'Revert to Draft'}
        </button>
      ) : null}
    </div>
  );
}

export function StudioControlsPanel({
  title,
  titleError,
  parameterGroups,
  draftInputs,
  fieldErrors,
  isPublishing,
  isUnpublishing = false,
  publishError,
  handoffNotice,
  publishedScene,
  onTitleChange,
  onParameterChange,
  onOpenExport,
  onPublish,
  onUnpublishScene,
}: StudioControlsPanelProps) {
  const hasValidationErrors = Boolean(titleError) || Object.keys(fieldErrors).length > 0;

  return (
    <section className="vs-controls" aria-label="Scene Parameter Controls">
      <SceneTitleSection title={title} titleError={titleError} onTitleChange={onTitleChange} />

      {parameterGroups.map((group) => (
        <section key={group.key} className="vs-controls__group">
          <h2 className="vs-controls__group-title">{group.label}</h2>
          {group.parameters.map((param) => (
            <StudioParameterField
              key={param.key}
              param={param}
              rawValue={draftInputs[param.key]}
              error={fieldErrors[param.key]}
              onParameterChange={onParameterChange}
            />
          ))}
        </section>
      ))}

      <StudioActionsFooter
        handoffNotice={handoffNotice}
        publishError={publishError}
        isPublishing={isPublishing}
        isUnpublishing={isUnpublishing}
        isSuspended={publishedScene?.status === 'suspended'}
        canRevertToDraft={publishedScene !== null && publishedScene.status === 'published'}
        hasValidationErrors={hasValidationErrors}
        onOpenExport={onOpenExport}
        onPublish={onPublish}
        onUnpublishScene={onUnpublishScene}
      />

      {publishedScene ? <PublishedPosterCard scene={publishedScene} /> : null}
    </section>
  );
}
