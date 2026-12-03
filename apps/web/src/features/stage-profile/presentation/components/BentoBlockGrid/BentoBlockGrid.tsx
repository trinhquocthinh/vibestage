import { useState } from 'react';
import type { MyStageProfileSceneItem } from '@vibestage/contracts';
import { handleSpaLinkClick } from '@web/shared/routing/appRoute.js';
import { SegmentedControl, type SegmentedOption } from '@web/shared/ui/SegmentedControl.js';
import { getBuilderI18n } from '../../../application/builderI18n.js';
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
const STATUS_META = {
  published: ['statusPublished', 'vs-stage-badge--published'],
  archived_by_downgrade: ['statusArchived', 'vs-bento-st--warn'],
  suspended: ['statusSuspended', 'vs-stage-badge--suspended'],
} as const;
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
  const { tb, tc } = getBuilderI18n();
  const id = p.block.sceneId;
  const st = p.scene?.status ?? 'published';
  const [label, cls] =
    st === 'draft'
      ? [tb('blockDraftBadge'), 'vs-bento-st--warn']
      : [tc(STATUS_META[st][0]), STATUS_META[st][1]];
  return (
    <div className="vs-bento-top">
      <div className="vs-stage-row">
        <h3 className="vs-bento-title">{p.title}</h3>
        <span className={`vs-stage-badge ${cls}`} data-testid={`stage-block-status-${id}`}>
          {label}
        </span>
      </div>
      <div className="vs-bento-acts">
        {(
          [
            ['up', 'moveBlockUpAriaLabel', '↑', p.index === 0],
            ['down', 'moveBlockDownAriaLabel', '↓', p.index === p.total - 1],
          ] as const
        ).map(([direction, key, glyph, atEdge]) => (
          <button
            key={direction}
            type="button"
            className="vs-bento-icon"
            aria-label={tb(key, { title: p.title })}
            data-testid={`stage-block-${direction}-${id}`}
            disabled={p.locked || atEdge}
            onClick={() => p.onAction({ kind: 'move', sceneId: id, direction })}
          >
            {glyph}
          </button>
        ))}
        <button
          type="button"
          className="vs-bento-icon vs-bento-icon--del"
          aria-label={tb('removeBlockAriaLabel', { title: p.title })}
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
  const { tb } = getBuilderI18n();
  const [inlineErr, setInlineErr] = useState<string | null>(null);
  const err = serverUrlError ?? inlineErr;
  const inputId = `stage-block-url-${block.sceneId}`;
  return (
    <div className="vs-bento-url">
      <label className="vs-bento-lbl" htmlFor={inputId}>
        {tb('targetUrlLabel')}
      </label>
      <input
        id={inputId}
        data-testid={inputId}
        type="text"
        className={`vs-stage-in vs-bento-url__in${err ? ' vs-bento-url__in--err' : ''}`}
        value={block.targetUrl}
        disabled={locked}
        placeholder={tb('targetUrlPlaceholder')}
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
  const { tb } = getBuilderI18n();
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
            <span>{tb('blockHiddenNotice')}</span>
            <a className="vs-bento-hidden__lnk" href={href} onClick={(e) => handleSpaLinkClick(e, href)}>
              {tb('openInStudioLink')}
            </a>
          </div>
        ) : null}
        <div className="vs-bento-controls">
          <div className="vs-bento-span">
            <span className="vs-bento-lbl">{tb('tileSpanLabel')}</span>
            <SegmentedControl
              ariaLabel={tb('tileSpanAriaLabel', { title })}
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
  const { tb } = getBuilderI18n();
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
      <span className="vs-bento-add__lbl">
        {tb('addPublishedSceneCta', { remaining: quota.remainingSlots })}
      </span>
    </button>
  ) : (
    <div className="vs-bento-limit" role="status" data-testid="stage-quota-limit-banner">
      <strong>{tb('quotaReachedTitle', { active: quota.activeCount, max: quota.effectiveMax, plan })}</strong>
      <span className="vs-stage-mono">{tb('quotaReachedHelp')}</span>
    </div>
  );
}
// Lưới quản lý các khối Bento trên màn hình S4 (/builder) bám thiết kế Stitch và tokens.css.
export function BentoBlockGrid(props: BentoBlockGridProps) {
  const { tb } = getBuilderI18n();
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
            {tb('bentoGridHeading')}
          </h2>
          <p className="vs-stage-help">{tb('bentoGridHelp')}</p>
        </div>
        <span className="vs-stage-mono">{tb('bentoLayoutLabel')}</span>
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
