import type { MyStageProfileSceneItem } from '@vibestage/contracts';
import { handleSpaLinkClick } from '@web/shared/routing/appRoute.js';
import type {
  StageBuilderQuotaInfo,
  StageBuilderReadyState,
} from '../../../application/orchestrateStageBuilder.js';
import type { StageBlockMutationAction } from '../../../application/stageBuilderBlockActions.js';
import './MyScenesRail.css';

interface MyScenesRailProps {
  readonly ready: StageBuilderReadyState;
  readonly quota: StageBuilderQuotaInfo;
  readonly onAction: (action: StageBlockMutationAction) => void;
}

const STATUS_META: Record<
  MyStageProfileSceneItem['status'],
  { readonly label: string; readonly cls: string }
> = {
  published: { label: 'PUBLISHED', cls: 'vs-rail-st--pub' },
  draft: { label: 'DRAFT', cls: 'vs-rail-st--dft' },
  archived_by_downgrade: { label: 'ARCHIVED', cls: 'vs-rail-st--arc' },
  suspended: { label: 'SUSPENDED', cls: 'vs-rail-st--sus' },
};

function SceneActionControl(p: {
  readonly scene: MyStageProfileSceneItem;
  readonly inStage: boolean;
  readonly isAtLimit: boolean;
  readonly locked: boolean;
  readonly onAdd: () => void;
}) {
  const testId = `stage-scene-action-${p.scene.sceneId}`;
  if (p.inStage) {
    return (
      <span className="vs-rail-pill" data-testid={testId}>
        In Stage
      </span>
    );
  }
  if (p.scene.status === 'draft') {
    return (
      <button type="button" className="vs-rail-btn" data-testid={testId} disabled>
        Publish scene first
      </button>
    );
  }
  if (p.scene.status === 'archived_by_downgrade') {
    return (
      <button type="button" className="vs-rail-btn" data-testid={testId} disabled>
        Pro plan required
      </button>
    );
  }
  if (p.scene.status === 'suspended') {
    return (
      <button type="button" className="vs-rail-btn" data-testid={testId} disabled>
        Suspended
      </button>
    );
  }
  if (p.isAtLimit) {
    return (
      <div className="vs-rail-quota">
        <button type="button" className="vs-rail-btn" data-testid={testId} disabled>
          Quota reached
        </button>
        <span className="vs-stage-mono">ERR_STAGE_BLOCK_QUOTA_EXCEEDED</span>
      </div>
    );
  }
  return (
    <button
      type="button"
      className="vs-rail-btn vs-rail-btn--add"
      data-testid={testId}
      disabled={p.locked}
      onClick={p.onAdd}
    >
      + Add to Grid
    </button>
  );
}

function SceneRailItem(p: {
  readonly scene: MyStageProfileSceneItem;
  readonly inStage: boolean;
  readonly isAtLimit: boolean;
  readonly locked: boolean;
  readonly onAdd: () => void;
}) {
  const meta = STATUS_META[p.scene.status];
  const muted = !p.inStage && p.scene.status !== 'published';
  return (
    <li
      className={`vs-rail-card${muted ? ' vs-rail-card--muted' : ''}`}
      data-testid={`stage-scene-item-${p.scene.sceneId}`}
    >
      <div className="vs-rail-thumb">
        {p.scene.posterUrl ? (
          <img
            src={p.scene.posterUrl}
            alt={`${p.scene.title} thumbnail`}
            loading="lazy"
            className="vs-rail-thumb__img"
          />
        ) : (
          <span className="vs-stage-mono" aria-hidden="true">
            3D
          </span>
        )}
      </div>
      <div className="vs-rail-info">
        <h3 className="vs-rail-title">{p.scene.title}</h3>
        <div className="vs-rail-meta">
          <span className={`vs-rail-st ${meta.cls}`}>{meta.label}</span>
          <span className="vs-stage-sep" aria-hidden="true">
            ·
          </span>
          <span className="vs-stage-mono">{p.scene.remixCount} remixes</span>
        </div>
      </div>
      <SceneActionControl
        scene={p.scene}
        inStage={p.inStage}
        isAtLimit={p.isAtLimit}
        locked={p.locked}
        onAdd={p.onAdd}
      />
    </li>
  );
}

// Cột danh sách cảnh đã lưu của người dùng (My Scenes) trên màn S4 (/builder).
export function MyScenesRail({ ready, quota, onAction }: MyScenesRailProps) {
  const activeIds = new Set(ready.draft.blocks.map((block) => block.sceneId));
  const locked = ready.profile?.status === 'suspended';
  return (
    <aside
      id="stage-my-scenes-rail"
      tabIndex={-1}
      className="vs-stage-card vs-rail"
      aria-labelledby="stage-my-scenes-heading"
      data-testid="stage-my-scenes-rail"
    >
      <div className="vs-rail-hd">
        <div className="vs-stage-row">
          <h2 id="stage-my-scenes-heading" className="vs-rail-h2">
            My Scenes
          </h2>
          <span className="vs-rail-count" data-testid="stage-scenes-count">
            {ready.scenes.length}
          </span>
        </div>
        <a
          className="vs-rail-new"
          href="/studio"
          data-testid="stage-new-scene-link"
          onClick={(e) => handleSpaLinkClick(e, '/studio')}
        >
          + New in Studio
        </a>
      </div>
      {ready.scenes.length === 0 ? (
        <div className="vs-rail-empty" data-testid="stage-scenes-empty">
          <p className="vs-stage-help">No saved scenes yet. Create and publish your first scene in Studio.</p>
          <a
            className="vs-stage-btn vs-stage-btn--sec"
            href="/studio"
            onClick={(e) => handleSpaLinkClick(e, '/studio')}
          >
            Open Studio →
          </a>
        </div>
      ) : (
        <ul className="vs-rail-list">
          {ready.scenes.map((scene) => (
            <SceneRailItem
              key={scene.sceneId}
              scene={scene}
              inStage={activeIds.has(scene.sceneId)}
              isAtLimit={quota.isAtLimit}
              locked={locked}
              onAdd={() =>
                onAction({ kind: 'add', sceneId: scene.sceneId, effectiveMax: quota.effectiveMax })
              }
            />
          ))}
        </ul>
      )}
    </aside>
  );
}
