import { useState } from 'react';
import type { MyStageProfileSceneItem } from '@vibestage/contracts';
import { handleSpaLinkClick } from '@web/shared/routing/appRoute.js';
import { SegmentedControl, type SegmentedOption } from '@web/shared/ui/SegmentedControl.js';
import type {
  StageBuilderQuotaInfo,
  StageBuilderReadyState,
} from '../../../application/orchestrateStageBuilder.js';
import {
  validateTargetUrlInline,
  type StageBlockGridSpan,
  type StageBlockMutationAction,
  type StageBuilderBlockItem,
} from '../../../application/stageBuilderBlockActions.js';
import './BentoBlockGrid.css';

interface BentoBlockGridProps {
  readonly ready: StageBuilderReadyState;
  readonly scenes: readonly MyStageProfileSceneItem[];
  readonly quota: StageBuilderQuotaInfo;
  readonly onAction: (action: StageBlockMutationAction) => void;
  readonly onOpenScenePicker: () => void;
}
interface BlockCardProps {
  readonly block: StageBuilderBlockItem;
  readonly index: number;
  readonly total: number;
  readonly scene: MyStageProfileSceneItem | undefined;
  readonly serverUrlError?: string | undefined;
  readonly locked: boolean;
  readonly onAction: (action: StageBlockMutationAction) => void;
}
const SPANS: readonly StageBlockGridSpan[] = ['1x1', '2x1', '2x2'];
const STATUS_BADGE: Record<MyStageProfileSceneItem['status'], readonly [string, string]> = {
  published: ['PUBLISHED', 'vs-stage-badge--published'],
  draft: ['DRAFT · HIDDEN', 'vs-bento-st--warn'],
  archived_by_downgrade: ['ARCHIVED', 'vs-bento-st--warn'],
  suspended: ['SUSPENDED', 'vs-stage-badge--suspended'],
};
function BlockPoster({ scene, block, index, title }: BlockCardProps & { readonly title: string }) {
  return (
    <div className="vs-bento-poster">
      {scene?.posterUrl ? (
        <img src={scene.posterUrl} alt={`${title} preview`} loading="lazy" className="vs-bento-poster__img" />
      ) : (
        <div className="vs-bento-poster__ph" aria-hidden="true">
          <span className="vs-bento-poster__ring" />
          <span className="vs-stage-mono">{scene?.presetId ?? '3D Scene'}</span>
        </div>
      )}
      <span className="vs-bento-order" data-testid={`stage-block-order-${block.sceneId}`}>
        #{index + 1} · {block.gridSpan}
      </span>
    </div>
  );
}

function BlockHeaderRow(p: BlockCardProps & { readonly title: string }) {
  const id = p.block.sceneId;
  const [label, cls] = STATUS_BADGE[p.scene?.status ?? 'published'];
  return (
    <div className="vs-bento-top">
      <div className="vs-stage-row">
        <h3 className="vs-bento-title">{p.title}</h3>
        <span className={`vs-stage-badge ${cls}`} data-testid={`stage-block-status-${id}`}>
          {label}
        </span>
      </div>
      <div className="vs-bento-acts">
        <button
          type="button"
          className="vs-bento-icon"
          aria-label={`Move ${p.title} up`}
          data-testid={`stage-block-up-${id}`}
          disabled={p.locked || p.index === 0}
          onClick={() => p.onAction({ kind: 'move', sceneId: id, direction: 'up' })}
        >
          ↑
        </button>
        <button
          type="button"
          className="vs-bento-icon"
          aria-label={`Move ${p.title} down`}
          data-testid={`stage-block-down-${id}`}
          disabled={p.locked || p.index === p.total - 1}
          onClick={() => p.onAction({ kind: 'move', sceneId: id, direction: 'down' })}
        >
          ↓
        </button>
        <button
          type="button"
          className="vs-bento-icon vs-bento-icon--del"
          aria-label={`Remove ${p.title}`}
          data-testid={`stage-block-remove-${id}`}
          disabled={p.locked}
          onClick={() => p.onAction({ kind: 'remove', sceneId: id })}
        >
          ×
        </button>
      </div>
    </div>
  );
}

function BlockTargetUrlField({ block, serverUrlError, locked, onAction }: BlockCardProps) {
  const [inlineErr, setInlineErr] = useState<string | null>(null);
  const err = serverUrlError ?? inlineErr;
  const inputId = `stage-block-url-${block.sceneId}`;
  return (
    <div className="vs-bento-url">
      <label className="vs-bento-lbl" htmlFor={inputId}>
        TARGET URL
      </label>
      <input
        id={inputId}
        data-testid={inputId}
        type="text"
        className={`vs-stage-in vs-bento-url__in${err ? ' vs-bento-url__in--err' : ''}`}
        value={block.targetUrl}
        disabled={locked}
        placeholder="https://github.com/you or mailto:hi@domain.com"
        aria-invalid={Boolean(err)}
        onChange={(e) => {
          onAction({ kind: 'url', sceneId: block.sceneId, targetUrl: e.target.value });
          setInlineErr(validateTargetUrlInline(e.target.value));
        }}
        onBlur={() => setInlineErr(validateTargetUrlInline(block.targetUrl))}
      />
      {err ? (
        <div className="vs-stage-alert" role="alert" data-testid={`stage-block-url-error-${block.sceneId}`}>
          {err}
        </div>
      ) : null}
    </div>
  );
}

function BentoBlockCard(p: BlockCardProps) {
  const title = p.scene?.title ?? p.block.sceneId;
  const href = `/scenes/${encodeURIComponent(p.block.sceneId)}`;
  return (
    <article
      className={`vs-bento-card vs-bento-card--${p.block.gridSpan}`}
      data-testid={`stage-block-card-${p.block.sceneId}`}
      data-grid-span={p.block.gridSpan}
    >
      <BlockPoster {...p} title={title} />
      <div className="vs-bento-body">
        <BlockHeaderRow {...p} title={title} />
        {p.scene?.status === 'draft' ? (
          <div
            className="vs-bento-hidden"
            role="status"
            data-testid={`stage-block-hidden-${p.block.sceneId}`}
          >
            <span>Hidden on public stage. Re-publish in Studio or remove from grid.</span>
            <a className="vs-bento-hidden__lnk" href={href} onClick={(e) => handleSpaLinkClick(e, href)}>
              Open in Studio →
            </a>
          </div>
        ) : null}
        <div className="vs-bento-controls">
          <div className="vs-bento-span">
            <span className="vs-bento-lbl">TILE SPAN</span>
            <SegmentedControl
              ariaLabel={`Tile span for ${title}`}
              options={SPANS.map((s): SegmentedOption<StageBlockGridSpan> => ({
                value: s,
                label: s,
                testId: `stage-block-span-${p.block.sceneId}-${s}`,
              }))}
              value={p.block.gridSpan}
              disabled={p.locked}
              compact
              onChange={(gridSpan) => p.onAction({ kind: 'span', sceneId: p.block.sceneId, gridSpan })}
            />
          </div>
          <BlockTargetUrlField {...p} />
        </div>
      </div>
    </article>
  );
}
function GridTailSlot({ ready, quota, onOpenScenePicker }: BentoBlockGridProps) {
  const locked = ready.profile?.status === 'suspended';
  const plan = ready.user.subscriptionPlan === 'pro' ? 'Pro' : 'Free';
  return !quota.isAtLimit ? (
    <button
      type="button"
      className="vs-bento-add"
      data-testid="stage-add-slot-btn"
      disabled={locked}
      onClick={onOpenScenePicker}
    >
      <span className="vs-bento-add__plus" aria-hidden="true">
        +
      </span>
      <span className="vs-bento-add__lbl">+ Add published scene ({quota.remainingSlots} remaining)</span>
    </button>
  ) : (
    <div className="vs-bento-limit" role="status" data-testid="stage-quota-limit-banner">
      <strong>
        {quota.activeCount}/{quota.effectiveMax} blocks used on {plan} plan
      </strong>
      <span className="vs-stage-mono">Remove an active block or upgrade to Pro to add more scenes.</span>
    </div>
  );
}
// Lưới quản lý các khối Bento trên màn hình S4 (/builder) bám thiết kế Stitch và tokens.css.
export function BentoBlockGrid(props: BentoBlockGridProps) {
  const sceneMap = new Map(props.scenes.map((s) => [s.sceneId, s]));
  const locked = props.ready.profile?.status === 'suspended';
  return (
    <section
      className="vs-stage-card vs-bento-panel"
      aria-labelledby="stage-bento-heading"
      data-testid="stage-bento-grid"
    >
      <div className="vs-bento-hd">
        <div>
          <h2 id="stage-bento-heading" className="vs-bento-h2">
            Stage Bento Grid
          </h2>
          <p className="vs-stage-help">
            Arrange published scenes, pick tile spans, and attach safe https:// or mailto: links.
          </p>
        </div>
        <span className="vs-stage-mono">Layout: Auto-Flow Dense</span>
      </div>
      <div className="vs-bento-grid">
        {props.ready.draft.blocks.map((block, index) => (
          <BentoBlockCard
            key={block.sceneId}
            block={block}
            index={index}
            total={props.ready.draft.blocks.length}
            scene={sceneMap.get(block.sceneId)}
            serverUrlError={props.ready.errors.blockTargetUrls?.[block.sceneId]}
            locked={locked}
            onAction={props.onAction}
          />
        ))}
        <GridTailSlot {...props} />
      </div>
    </section>
  );
}
