import type { MyStageProfileSceneItem } from '@vibestage/contracts';
import { handleSpaLinkClick } from '@web/shared/routing/appRoute.js';
import { getBuilderI18n } from '../../../application/builderI18n.js';
import type {
  StageBuilderQuotaInfo,
  StageBuilderReadyState,
} from '../../../application/orchestrateStageBuilder.js';
import type { StageBlockMutationAction } from '../../../application/stageBuilderBlockActions.js';
import './MyScenesRail.css';

interface MyScenesRailProps {
  readonly ready: StageBuilderReadyState;
  readonly scenes: readonly MyStageProfileSceneItem[];
  readonly quota: StageBuilderQuotaInfo;
  readonly pendingSceneId: string | null;
  readonly sceneActionError: string | null;
  readonly onAction: (action: StageBlockMutationAction) => void;
  readonly onUnpublishScene: (sceneId: string) => void;
}
const STATUS_META = {
  published: ['statusPublished', 'vs-rail-st--pub'],
  draft: ['statusDraft', 'vs-rail-st--dft'],
  archived_by_downgrade: ['statusArchived', 'vs-rail-st--arc'],
  suspended: ['statusSuspended', 'vs-rail-st--sus'],
} as const;
function ScenePrimaryAction(p: {
  readonly scene: MyStageProfileSceneItem;
  readonly inStage: boolean;
  readonly isAtLimit: boolean;
  readonly locked: boolean;
  readonly onAdd: () => void;
}) {
  const { tb } = getBuilderI18n();
  const testId = `stage-scene-action-${p.scene.sceneId}`;
  if (p.inStage) {
    return (
      <span className="vs-rail-pill" data-testid={testId}>
        {tb('inStageBadge')}
      </span>
    );
  }
  if (p.scene.status === 'draft') {
    const href = `/scenes/${encodeURIComponent(p.scene.sceneId)}`;
    return (
      <a
        className="vs-rail-btn vs-rail-btn--add"
        href={href}
        data-testid={testId}
        onClick={(e) => handleSpaLinkClick(e, href)}
      >
        {tb('publishInStudioLink')}
      </a>
    );
  }
  if (p.scene.status === 'archived_by_downgrade' || p.scene.status === 'suspended') {
    return (
      <button type="button" className="vs-rail-btn" data-testid={testId} disabled>
        {p.scene.status === 'suspended' ? tb('suspendedButton') : tb('proPlanRequiredButton')}
      </button>
    );
  }
  if (p.isAtLimit) {
    return (
      <div className="vs-rail-quota">
        <button type="button" className="vs-rail-btn" data-testid={testId} disabled>
          {tb('quotaReachedButton')}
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
      {tb('addToGridButton')}
    </button>
  );
}
function SceneThumb({ scene }: { readonly scene: MyStageProfileSceneItem }) {
  return (
    <div className="vs-rail-thumb">
      {scene.posterUrl ? (
        <img
          src={scene.posterUrl}
          alt={`${scene.title} thumbnail`}
          loading="lazy"
          className="vs-rail-thumb__img"
        />
      ) : (
        <span className="vs-stage-mono" aria-hidden="true">
          3D
        </span>
      )}
    </div>
  );
}
function ScenePublishedActions(p: {
  readonly scene: MyStageProfileSceneItem;
  readonly inStage: boolean;
  readonly locked: boolean;
  readonly isPending: boolean;
  readonly onUnpublish: () => void;
}) {
  const { tb } = getBuilderI18n();
  const showEdit = p.scene.status === 'published' || (p.scene.status === 'draft' && p.inStage);
  if (!showEdit) return null;
  const editHref = `/scenes/${encodeURIComponent(p.scene.sceneId)}`;
  return (
    <div className="vs-rail-sub">
      <a
        className="vs-rail-sub__lnk"
        href={editHref}
        aria-label={tb('editInStudioAriaLabel', { title: p.scene.title })}
        data-testid={`stage-scene-edit-${p.scene.sceneId}`}
        onClick={(e) => handleSpaLinkClick(e, editHref)}
      >
        {tb('editInStudioLink')}
      </a>
      {p.scene.status === 'published' ? (
        <button
          type="button"
          className="vs-rail-sub__btn"
          aria-label={tb('unpublishAriaLabel', { title: p.scene.title })}
          data-testid={`stage-scene-unpublish-${p.scene.sceneId}`}
          disabled={p.locked || p.isPending}
          onClick={p.onUnpublish}
        >
          {p.isPending ? tb('unpublishingButton') : tb('unpublishButton')}
        </button>
      ) : null}
    </div>
  );
}
function SceneRailItem(p: {
  readonly scene: MyStageProfileSceneItem;
  readonly inStage: boolean;
  readonly isAtLimit: boolean;
  readonly locked: boolean;
  readonly isPending: boolean;
  readonly onAdd: () => void;
  readonly onUnpublish: () => void;
}) {
  const { tb, tc } = getBuilderI18n();
  const [statusKey, cls] = STATUS_META[p.scene.status];
  const muted = !p.inStage && p.scene.status !== 'published';
  return (
    <li
      className={`vs-rail-card${muted ? ' vs-rail-card--muted' : ''}`}
      data-testid={`stage-scene-item-${p.scene.sceneId}`}
    >
      <div className="vs-rail-top">
        <SceneThumb scene={p.scene} />
        <div className="vs-rail-info">
          <h3 className="vs-rail-title">{p.scene.title}</h3>
          <div className="vs-rail-meta">
            <span className={`vs-rail-st ${cls}`}>{tc(statusKey)}</span>
            <span className="vs-stage-sep" aria-hidden="true">
              ·
            </span>
            <span className="vs-stage-mono">{tb('remixesCount', { count: p.scene.remixCount })}</span>
          </div>
        </div>
        <ScenePrimaryAction {...p} />
      </div>
      <ScenePublishedActions {...p} />
    </li>
  );
}
function RailHeader({ count }: { readonly count: number }) {
  const { tb } = getBuilderI18n();
  return (
    <div className="vs-rail-hd">
      <div className="vs-stage-row">
        <h2 id="stage-my-scenes-heading" className="vs-rail-h2">
          {tb('myScenesHeading')}
        </h2>
        <span className="vs-rail-count" data-testid="stage-scenes-count">
          {count}
        </span>
      </div>
      <a
        className="vs-rail-new"
        href="/studio"
        data-testid="stage-new-scene-link"
        onClick={(e) => handleSpaLinkClick(e, '/studio')}
      >
        {tb('newInStudioLink')}
      </a>
    </div>
  );
}
// Cột danh sách cảnh đã lưu của người dùng (My Scenes) trên màn S4 (/builder).
export function MyScenesRail(p: MyScenesRailProps) {
  const { tb } = getBuilderI18n();
  const activeIds = new Set(p.ready.draft.blocks.map((b) => b.sceneId));
  const locked = p.ready.profile?.status === 'suspended';
  return (
    <section
      id="stage-my-scenes-rail"
      tabIndex={-1}
      className="vs-stage-card vs-rail"
      aria-labelledby="stage-my-scenes-heading"
      data-testid="stage-my-scenes-rail"
    >
      <RailHeader count={p.scenes.length} />
      {p.sceneActionError ? (
        <div className="vs-stage-alert" role="alert" data-testid="stage-scenes-error">
          {p.sceneActionError}
        </div>
      ) : null}
      {p.scenes.length === 0 ? (
        <div className="vs-rail-empty" data-testid="stage-scenes-empty">
          <p className="vs-stage-help">{tb('myScenesEmpty')}</p>
          <a
            className="vs-stage-btn vs-stage-btn--sec"
            href="/studio"
            onClick={(e) => handleSpaLinkClick(e, '/studio')}
          >
            {tb('openStudioCta')}
          </a>
        </div>
      ) : (
        <ul className="vs-rail-list">
          {p.scenes.map((scene) => (
            <SceneRailItem
              key={scene.sceneId}
              scene={scene}
              inStage={activeIds.has(scene.sceneId)}
              isAtLimit={p.quota.isAtLimit}
              locked={locked}
              isPending={p.pendingSceneId === scene.sceneId}
              onAdd={() =>
                p.onAction({ kind: 'add', sceneId: scene.sceneId, effectiveMax: p.quota.effectiveMax })
              }
              onUnpublish={() => p.onUnpublishScene(scene.sceneId)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
